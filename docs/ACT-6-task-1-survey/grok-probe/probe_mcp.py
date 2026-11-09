#!/usr/bin/env python3
"""Disposable, offline ACT-6 probe. Keys correlate calls; they do not authenticate Bots.

Uses stdlib because the target has no third-party packages. Supports legacy MCP
initialization and the 2026-07-28 per-request metadata/discovery protocol.
"""

import sys

# The Bot's command uses -I without -B. Do not write import caches outside root.
sys.dont_write_bytecode = True

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import secrets
import stat
import time


MODERN_VERSION = "2026-07-28"
LEGACY_VERSIONS = ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05")
SUPPORTED_VERSIONS = (MODERN_VERSION, *LEGACY_VERSIONS)
VERSION_META = "io.modelcontextprotocol/protocolVersion"
SERVER_INFO = {"name": "actalog-act6-probe", "version": "0.1.0"}
ACTIVE_AGENT_PATH = Path("/home/box/agent-data/agents/active-agent.json")
UUID_PATTERN = re.compile(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
ENV_KEYS = (
    "CURSOR_CONVERSATION_ID", "CURSOR_REQUEST_ID", "CURSOR_AGENT",
    "AGENT_TRANSCRIPTS", "EXEC_DAEMON_CWD",
)
STRING = {"type": "string", "minLength": 1}
TOOLS = [
    {
        "name": "actalog_session_start",
        "description": "Start a process-lifetime correlation session. Use your own Bot name and visible native Bot ID. Not authentication.",
        "inputSchema": {
            "type": "object", "properties": {"bot_name": STRING, "native_bot_id": STRING},
            "required": ["bot_name"], "additionalProperties": False,
        },
    },
    {
        "name": "actalog_task_start",
        "description": "Start one task per user request. Use the returned task_id, never the optional probe label as an ID.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "session_key": STRING,
                "trigger": {"type": "string", "enum": ["chat", "routine", "webhook", "x_tag", "email", "slack"]},
                "native_conversation_id": STRING, "native_request_id": STRING, "probe_task_id": STRING,
            },
            "required": ["session_key", "trigger"], "additionalProperties": False,
        },
    },
    {
        "name": "actalog_action_before",
        "description": "Record before an action on an open task. Show the returned synthetic feedback verbatim. Metadata values are not logged.",
        "inputSchema": {
            "type": "object",
            "properties": {"session_key": STRING, "task_id": STRING, "action_id": STRING, "metadata": {"type": "object"}},
            "required": ["session_key", "task_id", "action_id", "metadata"], "additionalProperties": False,
        },
    },
    {
        "name": "actalog_action_after",
        "description": "Record after an action on an open task. Show the returned synthetic feedback verbatim.",
        "inputSchema": {
            "type": "object",
            "properties": {"session_key": STRING, "task_id": STRING, "action_id": STRING, "outcome": STRING},
            "required": ["session_key", "task_id", "action_id", "outcome"], "additionalProperties": False,
        },
    },
    {
        "name": "actalog_task_close",
        "description": "Close a task. Later calls for that task fail. The session stays live until the process stops.",
        "inputSchema": {
            "type": "object", "properties": {"session_key": STRING, "task_id": STRING},
            "required": ["session_key", "task_id"], "additionalProperties": False,
        },
    },
    {
        "name": "actalog_feedback_poll",
        "description": "Return all synthetic feedback for an open task. This does not consume feedback.",
        "inputSchema": {
            "type": "object", "properties": {"session_key": STRING, "task_id": STRING},
            "required": ["session_key", "task_id"], "additionalProperties": False,
        },
    },
    {
        "name": "actalog_probe_environment",
        "description": "Read this server's PID, PPID, cwd, uptime, five allowed environment keys, and redacted active-agent.json structure now and at startup. CURSOR_AGENT is presence only. Profile strings are redacted unless they are UUIDs.",
        "inputSchema": {"type": "object", "properties": {}, "required": [], "additionalProperties": False},
    },
]
TOOL_SCHEMAS = {tool["name"]: tool["inputSchema"] for tool in TOOLS}


def timestamp():
    return datetime.now(timezone.utc).isoformat()


def environment_snapshot():
    return {
        key: (key in os.environ if key == "CURSOR_AGENT" else os.environ.get(key))
        for key in ENV_KEYS
    }


def redact_profile(value):
    if isinstance(value, str):
        return value if UUID_PATTERN.fullmatch(value) else "<redacted>"
    if isinstance(value, dict):
        return {key: redact_profile(item) for key, item in value.items()}
    if isinstance(value, list):
        return [redact_profile(item) for item in value]
    return value


def active_agent_snapshot(path):
    snapshot = {"exists": False, "mtime": None, "structure": None}
    try:
        info = path.lstat()
        snapshot.update(exists=True, mtime=info.st_mtime)
        if not stat.S_ISREG(info.st_mode):
            snapshot["error"] = "not_regular_file"
            return snapshot
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as source:
            info = os.fstat(source.fileno())
            snapshot["mtime"] = info.st_mtime
            if not stat.S_ISREG(info.st_mode):
                snapshot["error"] = "not_regular_file"
                return snapshot
            raw = source.read(65537)
        if len(raw) > 65536:
            snapshot["error"] = "too_large"
            return snapshot
        snapshot["structure"] = redact_profile(json.loads(raw, parse_constant=reject_non_json_constant))
    except FileNotFoundError:
        return {"exists": False, "mtime": None, "structure": None}
    except (ValueError, UnicodeDecodeError, RecursionError):
        snapshot["error"] = "invalid_json"
    except OSError:
        snapshot["error"] = "unreadable"
    return snapshot


class ToolError(Exception):
    pass


class ProtocolError(Exception):
    def __init__(self, code, message, data=None):
        super().__init__(message)
        self.code = code
        self.data = data


class Probe:
    def __init__(self, root):
        self.started = time.monotonic()
        self.start_time = timestamp()
        self.spawn_environment = environment_snapshot()
        self.spawn_active_agent = active_agent_snapshot(ACTIVE_AGENT_PATH)
        self.sessions = set()
        self.tasks = {}
        self.feedback_markers = set()
        self.legacy_version = None
        self.first_method = None
        root.mkdir(mode=0o700, exist_ok=True)
        # Do not follow a planted root/file symlink on the shared computer.
        self.root_fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        os.fchmod(self.root_fd, 0o700)
        self.log_fd = self.open_file("log.jsonl", os.O_APPEND)
        start_fd = self.open_file("server-start.json", 0)
        try:
            os.ftruncate(start_fd, 0)
            with os.fdopen(start_fd, "w", encoding="utf-8") as output:
                json.dump({
                    "pid": os.getpid(), "ppid": os.getppid(), "start_time": self.start_time,
                    "spawn_environment": self.spawn_environment,
                    "spawn_active_agent": self.spawn_active_agent,
                    "spawn_native_bot_id_env": self.spawn_environment["CURSOR_CONVERSATION_ID"],
                    "spawn_native_request_id_env": self.spawn_environment["CURSOR_REQUEST_ID"],
                }, output, ensure_ascii=True)
                output.write("\n")
        except BaseException:
            os.close(self.log_fd)
            os.close(self.root_fd)
            raise

    def open_file(self, name, flags):
        fd = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW | os.O_NONBLOCK | flags, 0o600, dir_fd=self.root_fd)
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            os.close(fd)
            raise OSError("Probe output must be a regular file with one link")
        os.fchmod(fd, 0o600)
        return fd

    def close(self):
        os.close(self.log_fd)
        os.close(self.root_fd)

    def log(self, record):
        environment = environment_snapshot()
        data = (json.dumps({
            "timestamp": timestamp(), "pid": os.getpid(),
            "environment": environment, "spawn_environment": self.spawn_environment,
            "native_bot_id_env": environment["CURSOR_CONVERSATION_ID"],
            "native_request_id_env": environment["CURSOR_REQUEST_ID"],
            "spawn_native_bot_id_env": self.spawn_environment["CURSOR_CONVERSATION_ID"],
            "spawn_native_request_id_env": self.spawn_environment["CURSOR_REQUEST_ID"],
            "active_agent": active_agent_snapshot(ACTIVE_AGENT_PATH),
            "spawn_active_agent": self.spawn_active_agent,
            **record,
        }, ensure_ascii=True, separators=(",", ":")) + "\n").encode("utf-8")
        # One append per short event reduces interleaving when clients launch separate processes.
        view = memoryview(data)
        while view:
            count = os.write(self.log_fd, view)
            view = view[count:]

    def request_record(self, message):
        method = message.get("method") if isinstance(message, dict) else None
        params = message.get("params", {}) if isinstance(message, dict) else {}
        params = params if isinstance(params, dict) else {}
        tool = params.get("name") if method == "tools/call" else None
        args = params.get("arguments", {})
        safe_args = {}
        schema = TOOL_SCHEMAS.get(tool) if isinstance(tool, str) else None
        if schema and isinstance(args, dict):
            for name in schema["properties"]:
                if name in args:
                    value = args[name]
                    if name == "metadata":
                        safe_args[name] = {"keys": sorted(value)} if isinstance(value, dict) else {"invalid_type": True}
                    elif isinstance(value, str):
                        safe_args[name] = value
                    else:
                        safe_args[name] = {"invalid_type": True}
        meta = params.get("_meta", {})
        meta = meta if isinstance(meta, dict) else {}
        requested = params.get("protocolVersion") if method == "initialize" else meta.get(VERSION_META)
        if self.first_method is None:
            self.first_method = method if isinstance(method, str) else "invalid"
        return {
            "request_id": message.get("id") if isinstance(message, dict) else None,
            "method": method if isinstance(method, str) else None,
            "tool": tool if isinstance(tool, str) else None, "args": safe_args,
            "first_method": self.first_method,
            "requested_protocol_version": requested if isinstance(requested, str) else None,
            "protocol_version": self.legacy_version,
        }

    def live_session(self, args):
        key = args.get("session_key")
        if key is None or key == "":
            raise ToolError("Missing session_key. Call actalog_session_start and retry.")
        if not isinstance(key, str):
            raise ToolError("Invalid session_key type. Call actalog_session_start and retry.")
        if key not in self.sessions:
            raise ToolError("Unknown session_key, including keys from a stopped or different server process. Call actalog_session_start and retry.")
        return key

    def open_task(self, args, session):
        task_id = args.get("task_id")
        if task_id is None or task_id == "":
            raise ToolError("Missing task_id. Call actalog_task_start with your live session_key and retry.")
        if not isinstance(task_id, str):
            raise ToolError("Invalid task_id type. Call actalog_task_start with your live session_key and retry.")
        task = self.tasks.get(task_id)
        if task is None:
            raise ToolError("Unknown task_id. Call actalog_task_start with your live session_key and retry.")
        if task["session_key"] != session:
            raise ToolError("task_id belongs to another session. Call actalog_task_start with your own live session_key and retry.")
        if task["closed"]:
            raise ToolError("Closed task_id. Call actalog_task_start with your live session_key and retry.")
        return task

    def call_tool(self, name, args):
        try:
            session = None
            task = None
            if name not in ("actalog_session_start", "actalog_probe_environment"):
                session = self.live_session(args)
                if name != "actalog_task_start":
                    task = self.open_task(args, session)
            schema = TOOL_SCHEMAS[name]
            if set(args) - set(schema["properties"]):
                raise ToolError("Unexpected argument. Use the listed inputSchema and retry.")
            for key, contract in schema["properties"].items():
                if key not in args:
                    if key in schema["required"]:
                        raise ToolError("Missing " + key + ". Supply the required argument and retry.")
                    continue
                value = args[key]
                if contract["type"] == "string" and (not isinstance(value, str) or not value.strip()):
                    raise ToolError("Invalid " + key + ". Supply a nonempty string and retry.")
                if contract["type"] == "object" and not isinstance(value, dict):
                    raise ToolError("Invalid " + key + ". Supply an object and retry.")
                if "enum" in contract and value not in contract["enum"]:
                    raise ToolError("Invalid " + key + ". Use a listed value and retry.")
            if name == "actalog_session_start":
                key = secrets.token_hex(16)
                while key in self.sessions:
                    key = secrets.token_hex(16)
                self.sessions.add(key)
                payload = {"session_key": key}
            elif name == "actalog_task_start":
                task_id = secrets.token_hex(16)
                while task_id in self.tasks:
                    task_id = secrets.token_hex(16)
                self.tasks[task_id] = {"session_key": session, "closed": False, "feedback": []}
                payload = {"task_id": task_id}
            elif name in ("actalog_action_before", "actalog_action_after"):
                marker = "ACTALOG_FEEDBACK_" + secrets.token_hex(3)
                while marker in self.feedback_markers:
                    marker = "ACTALOG_FEEDBACK_" + secrets.token_hex(3)
                self.feedback_markers.add(marker)
                phase = "before" if name == "actalog_action_before" else "after"
                feedback = marker + " Synthetic " + phase + " feedback recorded. This is test feedback, not action approval."
                task["feedback"].append(feedback)
                payload = {"feedback": feedback}
            elif name == "actalog_task_close":
                task["closed"] = True
                payload = {"status": "closed", "task_id": args["task_id"]}
            elif name == "actalog_feedback_poll":
                payload = {"feedback": list(task["feedback"])}
            else:
                payload = {
                    "pid": os.getpid(), "ppid": os.getppid(), "cwd": os.getcwd(),
                    "uptime_seconds": round(time.monotonic() - self.started, 6),
                    "environment": environment_snapshot(), "spawn_environment": self.spawn_environment,
                    "active_agent": active_agent_snapshot(ACTIVE_AGENT_PATH),
                    "spawn_active_agent": self.spawn_active_agent,
                }
            return {"content": [{"type": "text", "text": json.dumps(payload, ensure_ascii=True)}], "isError": False}
        except ToolError as error:
            return {"content": [{"type": "text", "text": str(error)}], "isError": True}

    def dispatch(self, message, record):
        if not isinstance(message, dict) or message.get("jsonrpc") != "2.0" or not isinstance(message.get("method"), str):
            raise ProtocolError(-32600, "Invalid JSON-RPC request")
        if "id" in message and (type(message["id"]) not in (str, int)):
            raise ProtocolError(-32600, "Request id must be a string or integer")
        method = message["method"]
        params = message.get("params", {})
        if not isinstance(params, dict):
            raise ProtocolError(-32602, "params must be an object")
        meta = params.get("_meta", {})
        if not isinstance(meta, dict):
            raise ProtocolError(-32602, "_meta must be an object")
        requested = meta.get(VERSION_META)
        if method == "initialize":
            version = params.get("protocolVersion")
            if not isinstance(version, str) or not isinstance(params.get("capabilities"), dict) or not isinstance(params.get("clientInfo"), dict):
                raise ProtocolError(-32602, "initialize requires protocolVersion, capabilities and clientInfo")
            self.legacy_version = version if version in LEGACY_VERSIONS else LEGACY_VERSIONS[0]
            record["protocol_version"] = self.legacy_version
            return {"protocolVersion": self.legacy_version, "capabilities": {"tools": {}}, "serverInfo": SERVER_INFO}
        if requested is not None:
            if requested not in SUPPORTED_VERSIONS:
                raise ProtocolError(-32022, "Unsupported protocol version", {"supported": list(SUPPORTED_VERSIONS), "requested": requested})
            record["protocol_version"] = requested
        modern = requested == MODERN_VERSION
        if modern and not isinstance(meta.get("io.modelcontextprotocol/clientCapabilities"), dict):
            raise ProtocolError(-32602, "Modern requests require clientCapabilities in _meta")
        if method == "server/discover":
            result = {"supportedVersions": list(SUPPORTED_VERSIONS), "capabilities": {"tools": {}}}
        elif method == "ping":
            result = {}
        elif method.startswith("notifications/") and "id" not in message:
            return None
        elif method == "tools/list":
            result = {"tools": TOOLS}
        elif method == "tools/call":
            name = params.get("name")
            args = params.get("arguments", {})
            if not isinstance(name, str) or name not in TOOL_SCHEMAS:
                raise ProtocolError(-32602, "Unknown tool")
            if not isinstance(args, dict):
                raise ProtocolError(-32602, "Tool arguments must be an object")
            result = self.call_tool(name, args)
        else:
            raise ProtocolError(-32601, "Method not found")
        if modern or method == "server/discover":
            result["resultType"] = "complete"
            result["_meta"] = {"io.modelcontextprotocol/serverInfo": SERVER_INFO}
        return result

    def handle(self, message, parse_error=False):
        record = self.request_record(message)
        # Log first so a failed dispatch still has a request record.
        self.log({**record, "event": "request"})
        try:
            if parse_error:
                raise ProtocolError(-32700, "Parse error")
            result = self.dispatch(message, record)
            response = {"jsonrpc": "2.0", "id": message.get("id"), "result": result}
        except ProtocolError as error:
            detail = {"code": error.code, "message": str(error)}
            if error.data is not None:
                detail["data"] = error.data
            response = {"jsonrpc": "2.0", "id": record["request_id"], "error": detail}
        if isinstance(message, dict) and "method" in message and "id" not in message:
            return None
        summary = response.get("error")
        if summary is None:
            result = response["result"]
            if record["method"] == "tools/call" and result is not None:
                content = result["content"][0]["text"]
                if result["isError"]:
                    summary = {"isError": True, "text": content}
                elif record["tool"] == "actalog_probe_environment":
                    summary = {"isError": False, "fields": sorted(json.loads(content))}
                else:
                    summary = {"isError": False, **json.loads(content)}
            elif record["method"] == "initialize":
                summary = result
            elif record["method"] == "tools/list":
                summary = {"tools": [tool["name"] for tool in TOOLS]}
            else:
                summary = result
        self.log({**record, "event": "response", "result_summary": summary})
        return response


def reject_non_json_constant(value):
    raise ValueError("Non-JSON numeric constant")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("/tmp/actalog-act6-probe"))
    parser.add_argument("--stdio", action="store_true", help="Use newline-delimited JSON-RPC on stdio")
    args = parser.parse_args()
    os.umask(0o077)
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    probe = Probe(args.root)
    try:
        for line in sys.stdin.buffer:
            try:
                message = json.loads(line, parse_constant=reject_non_json_constant)
            except (ValueError, UnicodeDecodeError, RecursionError):
                response = probe.handle(None, parse_error=True)
            else:
                response = probe.handle(message)
            if response is not None:
                sys.stdout.write(json.dumps(response, ensure_ascii=True, separators=(",", ":")) + "\n")
                sys.stdout.flush()
    finally:
        probe.close()


if __name__ == "__main__":
    main()
