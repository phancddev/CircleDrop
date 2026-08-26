import type { ReactNode } from "react";
import { IconAlert } from "./icons";

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ title, description, icon, action }: EmptyStateProps) {
  return (
    <div className="cd-empty">
      <div className="cd-empty__icon" aria-hidden="true">
        {icon ?? <IconAlert size={20} />}
      </div>
      <div className="cd-empty__title">{title}</div>
      <p className="cd-muted">{description}</p>
      {action}
    </div>
  );
}
