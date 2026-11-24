export const styled = (color: string) => <span style={{ color }} />;
export function component() {
  const Local = () => <span />;
  return [<Local />];
}
export const text = (label: string) => [<span>{label}</span>];
export const receiver = {
  Item: () => <span />,
  render() {
    return [<this.Item />];
  },
};
type Renderer = { render: () => unknown } & ThisType<() => null>;
export const renderer: Renderer = {
  render(): unknown {
    return [<this />];
  },
};
