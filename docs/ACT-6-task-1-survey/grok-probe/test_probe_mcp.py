"""Offline wire tests. All child processes and temporary files stay in this folder."""

import importlib.util
import json
import os
from pathlib import Path
import selectors
import stat
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch


HERE = Path(__file__).resolve().parent
SERVER = HERE / "probe_mcp.py"


class ProbeTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix="probe-test-", dir=HERE)
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name) / "run"
        env = dict(os.environ)
        env.update({
            "CURSOR_CONVERSATION_ID": "conversation-at-spawn",
            "CURSOR_REQUEST_ID": "request-at-spawn",
            "CURSOR_AGENT": "must-not-return-agent-value",
            "AGENT_TRANSCRIPTS": "/synthetic/transcripts",
            "EXEC_DAEMON_CWD": "/synthetic/cwd",
            "SAND_SYNTHETIC_SECRET": "must-not-return-sand-value",
            "UNRELATED_TOKEN": "must-not-return-token-value",
        })
        self.process = subprocess.Popen(
            [sys.executable, "-I", "-B", str(SERVER), "--root", str(self.root), "--stdio"],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            cwd=HERE, env=env,
        )
        self.addCleanup(self.stop)
        self.sequence = 0

    def stop(self):
        if self.process.stdin and not self.process.stdin.closed:
            self.process.stdin.close()
        try:
            self.process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            self.process.kill()
            self.process.wait(timeout=3)
        for stream in (self.process.stdout, self.process.stderr):
            if stream:
                stream.close()

    def read_message(self):
        with selectors.DefaultSelector() as selector:
            selector.register(self.process.stdout, selectors.EVENT_READ)
            self.assertTrue(selector.select(timeout=5), "Server did not reply within 5 seconds")
        line = self.process.stdout.readline()
        self.assertTrue(line, "Server closed stdout without a JSON-RPC reply")
        return json.loads(line)

    def rpc(self, method, params=None):
        self.sequence += 1
        request = {"jsonrpc": "2.0", "id": self.sequence, "method": method}
        if params is not None:
            request["params"] = params
        self.process.stdin.write((json.dumps(request) + "\n").encode())
        self.process.stdin.flush()
        response = self.read_message()
        self.assertEqual(response["id"], self.sequence)
        self.assertEqual(response["jsonrpc"], "2.0")
        return response

    def initialize(self, version="2025-11-25"):
        response = self.rpc("initialize", {
            "protocolVersion": version, "capabilities": {},
            "clientInfo": {"name": "offline-probe-test", "version": "1"},
        })
        self.assertNotIn("error", response)
        self.process.stdin.write(b'{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
        self.process.stdin.flush()
        return response["result"]

    def tool(self, name, arguments):
        response = self.rpc("tools/call", {"name": name, "arguments": arguments})
        self.assertNotIn("error", response)
        result = response["result"]
        self.assertEqual(len(result["content"]), 1)
        self.assertEqual(result["content"][0]["type"], "text")
        return result

    def value(self, result):
        self.assertFalse(result.get("isError", False), result)
        return json.loads(result["content"][0]["text"])

    def assert_tool_error(self, result, problem, recovery):
        self.assertIs(result["isError"], True)
        text = result["content"][0]["text"]
        self.assertIn(problem, text)
        self.assertIn(recovery, text)
        self.assertIn("retry", text.lower())

    def test_initialize_notification_and_ping(self):
        result = self.initialize()
        self.assertEqual(result["protocolVersion"], "2025-11-25")
        self.assertEqual(result["capabilities"], {"tools": {}})
        self.assertIn("name", result["serverInfo"])
        self.assertIn("version", result["serverInfo"])
        self.assertEqual(self.rpc("ping")["result"], {})
        # The notification must not put a response ahead of this ping.
        self.assertEqual(self.rpc("ping")["result"], {})

    def test_supported_version_echo_and_unsupported_fallback(self):
        for version in ("2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"):
            with self.subTest(version=version):
                self.assertEqual(self.initialize(version)["protocolVersion"], version)
        self.assertEqual(self.initialize("unsupported")["protocolVersion"], "2025-11-25")

    def test_tools_list_required_contracts(self):
        self.initialize()
        tools = {tool["name"]: tool for tool in self.rpc("tools/list")["result"]["tools"]}
        expected = {
            "actalog_session_start": ["bot_name"],
            "actalog_task_start": ["session_key", "trigger"],
            "actalog_action_before": ["session_key", "task_id", "action_id", "metadata"],
            "actalog_action_after": ["session_key", "task_id", "action_id", "outcome"],
            "actalog_task_close": ["session_key", "task_id"],
            "actalog_feedback_poll": ["session_key", "task_id"],
            "actalog_probe_environment": [],
        }
        self.assertEqual(set(tools), set(expected))
        for name, required in expected.items():
            with self.subTest(tool=name):
                schema = tools[name]["inputSchema"]
                self.assertEqual(schema["type"], "object")
                self.assertEqual(schema["required"], required)
                self.assertTrue(set(required) <= set(schema["properties"]))
                self.assertIs(schema["additionalProperties"], False)
        self.assertEqual(
            tools["actalog_task_start"]["inputSchema"]["properties"]["trigger"]["enum"],
            ["chat", "routine", "webhook", "x_tag", "email", "slack"],
        )
        self.assertEqual(tools["actalog_action_before"]["inputSchema"]["properties"]["metadata"]["type"], "object")

    def test_lifecycle_feedback_and_server_issued_ids(self):
        self.initialize()
        session = self.value(self.tool("actalog_session_start", {
            "bot_name": "Actalog - Test 1", "native_bot_id": "synthetic-bot-one",
        }))["session_key"]
        self.assertRegex(session, r"^[0-9a-f]{32}$")
        task = self.value(self.tool("actalog_task_start", {
            "session_key": session, "trigger": "chat", "probe_task_id": "P1-client-label",
            "native_conversation_id": "native-conversation", "native_request_id": "native-request",
        }))["task_id"]
        self.assertNotEqual(task, "P1-client-label")
        self.assertRegex(task, r"^[0-9a-f]{32}$")
        before = self.value(self.tool("actalog_action_before", {
            "session_key": session, "task_id": task, "action_id": "P1-write",
            "metadata": {"path": "/synthetic/P1.txt", "nested": {"secret": "hidden-metadata-value"}},
        }))
        after = self.value(self.tool("actalog_action_after", {
            "session_key": session, "task_id": task, "action_id": "P1-write", "outcome": "written",
        }))
        for payload in (before, after):
            self.assertRegex(payload["feedback"], r"ACTALOG_FEEDBACK_[0-9a-f]{6}\b")
        self.assertNotEqual(before["feedback"], after["feedback"])
        poll = self.value(self.tool("actalog_feedback_poll", {"session_key": session, "task_id": task}))
        self.assertEqual(poll["feedback"], [before["feedback"], after["feedback"]])
        self.assertEqual(self.value(self.tool("actalog_task_close", {"session_key": session, "task_id": task}))["status"], "closed")
        # Closing one task does not silently invalidate the session.
        next_task = self.value(self.tool("actalog_task_start", {"session_key": session, "trigger": "routine"}))["task_id"]
        self.assertNotEqual(task, next_task)

    def test_missing_unknown_and_wrong_type_session_keys_for_all_guarded_tools(self):
        self.initialize()
        for name, arguments in (
            ("actalog_task_start", {"trigger": "chat"}),
            ("actalog_action_before", {"task_id": "unknown", "action_id": "a", "metadata": {}}),
            ("actalog_action_after", {"task_id": "unknown", "action_id": "a", "outcome": "done"}),
            ("actalog_task_close", {"task_id": "unknown"}),
            ("actalog_feedback_poll", {"task_id": "unknown"}),
        ):
            for supplied, problem in ((None, "Missing"), ("", "Missing"), ("not-issued", "Unknown"), ({}, "Invalid")):
                with self.subTest(tool=name, key=supplied):
                    args = dict(arguments)
                    if supplied is not None:
                        args["session_key"] = supplied
                    self.assert_tool_error(self.tool(name, args), problem, "actalog_session_start")

    def test_missing_unknown_foreign_closed_and_wrong_type_tasks(self):
        self.initialize()
        first = self.value(self.tool("actalog_session_start", {"bot_name": "first"}))["session_key"]
        second = self.value(self.tool("actalog_session_start", {"bot_name": "second"}))["session_key"]
        task = self.value(self.tool("actalog_task_start", {"session_key": first, "trigger": "chat"}))["task_id"]
        closed = self.value(self.tool("actalog_task_start", {"session_key": first, "trigger": "chat"}))["task_id"]
        self.value(self.tool("actalog_task_close", {"session_key": first, "task_id": closed}))
        for name, extra in (
            ("actalog_action_before", {"action_id": "a", "metadata": {}}),
            ("actalog_action_after", {"action_id": "a", "outcome": "done"}),
            ("actalog_task_close", {}), ("actalog_feedback_poll", {}),
        ):
            for key, supplied, problem in (
                (first, None, "Missing"), (first, "", "Missing"),
                (first, "not-issued", "Unknown"), (first, {}, "Invalid"),
                (second, task, "another session"), (first, closed, "Closed"),
            ):
                with self.subTest(tool=name, task=supplied, session=key):
                    args = {"session_key": key, **extra}
                    if supplied is not None:
                        args["task_id"] = supplied
                    self.assert_tool_error(self.tool(name, args), problem, "actalog_task_start")

    def test_keys_from_another_process_are_unknown(self):
        self.initialize()
        old = self.value(self.tool("actalog_session_start", {"bot_name": "first"}))["session_key"]
        self.stop()
        self.process = subprocess.Popen(
            [sys.executable, "-I", "-B", str(SERVER), "--root", str(self.root), "--stdio"],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, cwd=HERE,
        )
        self.initialize()
        self.assert_tool_error(self.tool("actalog_task_start", {"session_key": old, "trigger": "chat"}), "Unknown", "actalog_session_start")
        rows = [json.loads(line) for line in (self.root / "log.jsonl").read_text().splitlines()]
        self.assertEqual(sum(row["tool"] == "actalog_session_start" and row["event"] == "request" for row in rows), 1)

    def test_complete_foreign_pair_is_not_authentication(self):
        self.initialize()
        one = self.value(self.tool("actalog_session_start", {"bot_name": "Test 1"}))["session_key"]
        self.value(self.tool("actalog_session_start", {"bot_name": "Test 2"}))
        task = self.value(self.tool("actalog_task_start", {"session_key": one, "trigger": "chat"}))["task_id"]
        # No authenticated caller identity is present in the MCP call.
        result = self.value(self.tool("actalog_action_before", {
            "session_key": one, "task_id": task, "action_id": "synthetic-replay", "metadata": {},
        }))
        self.assertIn("ACTALOG_FEEDBACK_", result["feedback"])

    def test_input_validation_is_visible_as_tool_errors(self):
        self.initialize()
        self.assertIs(self.tool("actalog_session_start", {})["isError"], True)
        session = self.value(self.tool("actalog_session_start", {"bot_name": "first"}))["session_key"]
        task = self.value(self.tool("actalog_task_start", {"session_key": session, "trigger": "chat"}))["task_id"]
        for name, args in (
            ("actalog_task_start", {"session_key": session, "trigger": "bad"}),
            ("actalog_task_start", {"session_key": session, "trigger": "chat", "probe_task_id": []}),
            ("actalog_action_before", {"session_key": session, "task_id": task, "action_id": "a", "metadata": "not-an-object"}),
            ("actalog_action_before", {"session_key": session, "task_id": task, "metadata": {}}),
            ("actalog_action_after", {"session_key": session, "task_id": task, "action_id": "a", "outcome": 3}),
            ("actalog_probe_environment", {"extra": "not-allowed"}),
        ):
            with self.subTest(tool=name, args=args):
                self.assertIs(self.tool(name, args)["isError"], True)

    def test_probe_environment_has_only_allowed_values(self):
        self.initialize()
        payload = self.value(self.tool("actalog_probe_environment", {}))
        self.assertEqual(set(payload), {"pid", "ppid", "cwd", "uptime_seconds", "environment", "spawn_environment", "active_agent", "spawn_active_agent"})
        expected = {
            "CURSOR_CONVERSATION_ID": "conversation-at-spawn",
            "CURSOR_REQUEST_ID": "request-at-spawn", "CURSOR_AGENT": True,
            "AGENT_TRANSCRIPTS": "/synthetic/transcripts", "EXEC_DAEMON_CWD": "/synthetic/cwd",
        }
        self.assertEqual(payload["environment"], expected)
        self.assertEqual(payload["spawn_environment"], expected)
        self.assertEqual(payload["pid"], self.process.pid)
        self.assertEqual(payload["ppid"], os.getpid())
        self.assertEqual(payload["cwd"], str(HERE))
        self.assertGreaterEqual(payload["uptime_seconds"], 0)
        later = self.value(self.tool("actalog_probe_environment", {}))
        self.assertGreaterEqual(later["uptime_seconds"], payload["uptime_seconds"])
        self.assertNotIn("must-not-return", json.dumps(payload))

    def test_active_agent_snapshot_redacts_strings_and_tracks_changes(self):
        spec = importlib.util.spec_from_file_location("probe_profile_test", SERVER)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        profile = Path(self.directory.name) / "active-agent.json"
        bot_id = "2f0a4d02-c9d1-4050-982d-d173dcbf7ba1"
        profile.write_text(json.dumps({
            "id": bot_id, "name": "hidden-bot-name", "token": "hidden-token",
            "nested": ["hidden-value", {"owner": bot_id}], "count": 2, "active": True,
            "null": None, "not_exact_uuid": "prefix-" + bot_id,
        }))
        self.assertTrue(hasattr(module, "active_agent_snapshot"), "Active-agent snapshots are not implemented")
        snapshot = module.active_agent_snapshot(profile)
        self.assertIs(snapshot["exists"], True)
        self.assertEqual(snapshot["mtime"], profile.stat().st_mtime)
        self.assertEqual(snapshot["structure"], {
            "id": bot_id, "name": "<redacted>", "token": "<redacted>",
            "nested": ["<redacted>", {"owner": bot_id}], "count": 2,
            "active": True, "null": None, "not_exact_uuid": "<redacted>",
        })
        with patch.object(module, "ACTIVE_AGENT_PATH", profile):
            probe = module.Probe(Path(self.directory.name) / "profile-check")
            try:
                profile.write_text(json.dumps({"id": "19c01e5b-80f0-4458-9ac6-ab0f5de59eda", "name": "hidden-new-name"}))
                payload = self.value(probe.call_tool("actalog_probe_environment", {}))
                self.assertEqual(payload["spawn_active_agent"]["structure"]["id"], bot_id)
                self.assertEqual(payload["active_agent"]["structure"]["id"], "19c01e5b-80f0-4458-9ac6-ab0f5de59eda")
                self.assertNotIn("hidden-", json.dumps(payload))
                profile.write_text("not-json hidden-invalid-value")
                invalid = module.active_agent_snapshot(profile)
                self.assertIsNone(invalid["structure"])
                self.assertEqual(invalid["error"], "invalid_json")
                profile.unlink()
                self.assertEqual(module.active_agent_snapshot(profile), {"exists": False, "mtime": None, "structure": None})
                target = Path(self.directory.name) / "not-a-profile"
                target.write_text('"hidden-symlink-value"')
                profile.symlink_to(target)
                denied = module.active_agent_snapshot(profile)
                self.assertIsNone(denied["structure"])
                self.assertEqual(denied["error"], "not_regular_file")
            finally:
                probe.close()

    def test_environment_reads_call_time_values_and_keeps_spawn_snapshot(self):
        # A parent cannot change a running child's environment. Exercise that one
        # behavior in-process with an isolated environment and a separate root.
        spec = importlib.util.spec_from_file_location("probe_under_test", SERVER)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        with patch.dict(os.environ, {"CURSOR_REQUEST_ID": "spawn-request"}, clear=True):
            probe = module.Probe(Path(self.directory.name) / "environment-check")
            try:
                os.environ["CURSOR_REQUEST_ID"] = "call-request"
                os.environ["CURSOR_AGENT"] = "hidden-agent-value"
                os.environ["SAND_SYNTHETIC_SECRET"] = "hidden-secret"
                payload = self.value(probe.call_tool("actalog_probe_environment", {}))
                self.assertEqual(payload["environment"]["CURSOR_REQUEST_ID"], "call-request")
                self.assertEqual(payload["spawn_environment"]["CURSOR_REQUEST_ID"], "spawn-request")
                self.assertIs(payload["environment"]["CURSOR_AGENT"], True)
                self.assertIs(payload["spawn_environment"]["CURSOR_AGENT"], False)
                self.assertIsNone(payload["environment"]["CURSOR_CONVERSATION_ID"])
                self.assertNotIn("hidden-", json.dumps(payload))
            finally:
                probe.close()

    def test_logs_are_redacted_complete_and_private(self):
        self.initialize()
        session = self.value(self.tool("actalog_session_start", {"bot_name": "Test 1"}))["session_key"]
        task = self.value(self.tool("actalog_task_start", {"session_key": session, "trigger": "chat", "probe_task_id": "P1"}))["task_id"]
        self.value(self.tool("actalog_action_before", {
            "session_key": session, "task_id": task, "action_id": "a",
            "metadata": {"target": "hidden-metadata-value", "nested": {"x": "another-hidden-value"}},
        }))
        self.value(self.tool("actalog_probe_environment", {}))
        self.rpc("ping", {"unexpected": "hidden-unexpected-value"})
        self.assertIs(self.tool("actalog_session_start", {"bot_name": "Test", "secret": "hidden-extra-value"})["isError"], True)
        text = (self.root / "log.jsonl").read_text()
        rows = [json.loads(line) for line in text.splitlines()]
        for hidden in ("hidden-metadata-value", "another-hidden-value", "hidden-unexpected-value", "hidden-extra-value", "must-not-return"):
            self.assertNotIn(hidden, text)
        requests = [row for row in rows if row["event"] == "request"]
        responses = [row for row in rows if row["event"] == "response"]
        self.assertEqual(len(requests), self.sequence + 1)
        self.assertEqual(len(responses), self.sequence)
        self.assertTrue(any(row["method"] == "notifications/initialized" for row in requests))
        for row in rows:
            self.assertTrue({"timestamp", "pid", "request_id", "method", "tool", "args", "environment", "spawn_environment"} <= set(row))
            self.assertEqual(row["environment"]["CURSOR_REQUEST_ID"], "request-at-spawn")
            self.assertEqual(row["spawn_environment"]["CURSOR_CONVERSATION_ID"], "conversation-at-spawn")
            self.assertIs(row["environment"]["CURSOR_AGENT"], True)
            self.assertEqual(row["native_bot_id_env"], "conversation-at-spawn")
            self.assertEqual(row["native_request_id_env"], "request-at-spawn")
            self.assertEqual(row["spawn_native_bot_id_env"], "conversation-at-spawn")
            self.assertTrue({"exists", "mtime", "structure"} <= set(row["active_agent"]))
            self.assertTrue({"exists", "mtime", "structure"} <= set(row["spawn_active_agent"]))
        action = next(row for row in requests if row["tool"] == "actalog_action_before")
        self.assertEqual(action["args"]["metadata"], {"keys": ["nested", "target"]})
        reply = next(row for row in responses if row["tool"] == "actalog_action_before")
        self.assertRegex(reply["result_summary"]["feedback"], r"ACTALOG_FEEDBACK_[0-9a-f]{6}\b")
        start = json.loads((self.root / "server-start.json").read_text())
        self.assertEqual(set(start), {"pid", "ppid", "start_time", "spawn_environment", "spawn_active_agent", "spawn_native_bot_id_env", "spawn_native_request_id_env"})
        self.assertEqual(start["pid"], self.process.pid)
        self.assertIs(start["spawn_environment"]["CURSOR_AGENT"], True)
        self.assertEqual(stat.S_IMODE(self.root.stat().st_mode), 0o700)
        for filename in ("log.jsonl", "server-start.json"):
            self.assertEqual(stat.S_IMODE((self.root / filename).stat().st_mode), 0o600)
        self.assertEqual({path.name for path in self.root.iterdir()}, {"log.jsonl", "server-start.json"})

    def test_modern_discovery_and_calls_need_no_initialize(self):
        meta = {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientCapabilities": {},
            "io.modelcontextprotocol/clientInfo": {"name": "modern-test", "version": "1"},
        }
        discovery = self.rpc("server/discover", {"_meta": meta})["result"]
        self.assertIn("2026-07-28", discovery["supportedVersions"])
        self.assertEqual(discovery["capabilities"], {"tools": {}})
        self.assertEqual(discovery["resultType"], "complete")
        self.assertIn("io.modelcontextprotocol/serverInfo", discovery["_meta"])
        listing = self.rpc("tools/list", {"_meta": meta})["result"]
        self.assertEqual(len(listing["tools"]), 7)
        self.assertEqual(listing["resultType"], "complete")
        result = self.rpc("tools/call", {
            "_meta": meta, "name": "actalog_session_start", "arguments": {"bot_name": "modern"},
        })["result"]
        self.assertEqual(result["resultType"], "complete")
        self.assertIn("session_key", self.value(result))
        bad_meta = {**meta, "io.modelcontextprotocol/protocolVersion": "1900-01-01"}
        error = self.rpc("tools/list", {"_meta": bad_meta})["error"]
        self.assertEqual(error["code"], -32022)
        self.assertEqual(error["data"]["requested"], "1900-01-01")
        self.assertIn("2026-07-28", error["data"]["supported"])
        rows = [json.loads(line) for line in (self.root / "log.jsonl").read_text().splitlines()]
        self.assertTrue(all(row["first_method"] == "server/discover" for row in rows))
        self.assertEqual(rows[0]["requested_protocol_version"], "2026-07-28")
        self.assertEqual(rows[1]["protocol_version"], "2026-07-28")

    def test_tools_without_any_handshake_are_available(self):
        self.assertEqual(len(self.rpc("tools/list")["result"]["tools"]), 7)
        self.assertIn("session_key", self.value(self.tool("actalog_session_start", {"bot_name": "no-handshake"})))

    def test_protocol_errors_do_not_crash_server(self):
        self.initialize()
        self.process.stdin.write(b'not-json\n')
        self.process.stdin.flush()
        self.assertEqual(self.read_message()["error"]["code"], -32700)
        self.process.stdin.write(b'[]\n')
        self.process.stdin.flush()
        self.assertEqual(self.read_message()["error"]["code"], -32600)
        self.assertEqual(self.rpc("unknown")["error"]["code"], -32601)
        self.assertEqual(self.rpc("tools/call", {"name": "unknown", "arguments": {}})["error"]["code"], -32602)
        self.assertEqual(self.rpc("tools/call", {"name": "actalog_session_start", "arguments": []})["error"]["code"], -32602)
        self.assertEqual(self.rpc("ping")["result"], {})


if __name__ == "__main__":
    unittest.main()
