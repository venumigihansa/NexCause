import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { Markdown, PermissionGate, StatusBadge } from "./components";

describe("shared UI components", () => {
  it("renders status badges", () => {
    render(<StatusBadge status="running" />);
    expect(screen.getByText("running")).toBeInTheDocument();
  });

  it("hides permission gated controls without the required scope", () => {
    render(
      <MemoryRouter>
        <PermissionGate permissions={["apps:read"]} require="apps:create">
          <button>Create app</button>
        </PermissionGate>
      </MemoryRouter>,
    );
    expect(screen.queryByText("Create app")).not.toBeInTheDocument();
  });

  it("renders agent markdown as elements without injecting HTML", () => {
    const { container } = render(
      <Markdown text={"### Root cause\n- **Missing** `POSTGRES_PASSWORD`\n- second\n\n<img src=x onerror=alert(1)>"} />,
    );
    expect(screen.getByText("Root cause").tagName).toBe("H4");
    expect(screen.getByText("Missing").tagName).toBe("STRONG");
    expect(screen.getByText("POSTGRES_PASSWORD").tagName).toBe("CODE");
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(container.querySelector("img")).toBeNull();
  });
});
