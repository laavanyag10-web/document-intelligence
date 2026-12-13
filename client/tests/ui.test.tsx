import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { StatusBadge } from "../src/components/StatusBadge";
import { AuthProvider } from "../src/features/auth/AuthContext";
import { LoginPage } from "../src/features/auth/LoginPage";

describe("React dashboard components", () => {
  it("renders status badges with readable labels", () => {
    render(
      <div>
        <StatusBadge status="Queued" />
        <StatusBadge status="OcrInProgress" />
        <StatusBadge status="Completed" />
        <StatusBadge status="Failed" />
      </div>
    );

    expect(screen.getByText("Queued")).toBeInTheDocument();
    expect(screen.getByText("OCR In Progress")).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
  });

  it("renders LoginPage email and password fields", () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign In" })).toBeInTheDocument();
  });
});
