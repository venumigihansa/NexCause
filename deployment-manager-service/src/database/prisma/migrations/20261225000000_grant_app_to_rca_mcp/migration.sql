-- The MCP server joins "App" when it builds RCA context; without this grant every RCA run fails.
GRANT SELECT ON "App" TO rca_mcp;
