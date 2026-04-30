export type McpServerConfig = {
  name: string;
  command: string;
  args: string[];
  cwd?: string;
};

export type McpTool = {
  name: string;
  description: string;
  inputSchema: unknown;
};
