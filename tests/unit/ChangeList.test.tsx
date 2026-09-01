import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChangeList } from "@/components/ChangeList";
import type { ScanDiff } from "@domain/types";

const DIFF: ScanDiff = {
  baselineSnapshotId: "old",
  currentSnapshotId: "new",
  baselineCreatedAt: 1,
  currentCreatedAt: 2,
  unfollowed: ["alice"],
  newFollowers: ["dana"],
  newlyFollowing: [],
  noLongerFollowing: [],
  nonFollowers: ["celebrity"],
};

describe("ChangeList unfollow tab", () => {
  it("defaults to unfollowed and does not list not-following-back accounts", () => {
    render(<ChangeList diff={DIFF} />);
    expect(screen.getByText("@alice")).toBeInTheDocument();
    expect(screen.queryByText("@celebrity")).not.toBeInTheDocument();
    expect(
      screen.getByText(/not people you follow who never followed you back/i),
    ).toBeInTheDocument();
  });

  it("following mode only shows following deltas", () => {
    render(
      <ChangeList
        diff={{
          ...DIFF,
          newlyFollowing: ["eve"],
          noLongerFollowing: ["frank"],
        }}
        mode="following"
      />,
    );
    expect(screen.getByText("@frank")).toBeInTheDocument();
    expect(screen.queryByText("@alice")).not.toBeInTheDocument();
    expect(screen.queryByText("@celebrity")).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /you unfollowed/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /new following/i })).toBeInTheDocument();
  });
});
