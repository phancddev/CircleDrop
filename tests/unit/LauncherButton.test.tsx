import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LauncherButton } from "@/components/LauncherButton";

describe("LauncherButton", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("opens on a normal click", () => {
    const onToggle = vi.fn();
    render(<LauncherButton isOpen={false} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("button", { name: "Open CircleDrop" }));
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it("moves on pointer drag without toggling", () => {
    const onToggle = vi.fn();
    render(<LauncherButton isOpen={false} onToggle={onToggle} />);
    const button = screen.getByRole("button", { name: "Open CircleDrop" });
    Object.defineProperty(button, "getBoundingClientRect", {
      value: () => ({ left: 100, top: 100, width: 48, height: 48 }),
    });

    fireEvent.pointerDown(button, {
      pointerId: 1,
      button: 0,
      clientX: 110,
      clientY: 110,
    });
    fireEvent.pointerMove(button, {
      pointerId: 1,
      clientX: 210,
      clientY: 210,
    });
    fireEvent.pointerUp(button, {
      pointerId: 1,
      clientX: 210,
      clientY: 210,
    });
    fireEvent.click(button);

    expect(onToggle).not.toHaveBeenCalled();
    expect(localStorage.getItem("circledrop_launcher_position_v1")).toContain('"x":200');
  });
});
