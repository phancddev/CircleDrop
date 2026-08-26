/**
 * Tiny confirm dialog rendered into the Shadow Root.
 * Returns true if the user confirmed, false otherwise.
 */
export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export async function confirmDestructive(options: ConfirmOptions): Promise<boolean> {
  const host = getCurrentShadowHost();
  if (!host) {
    return globalConfirmFallback(options);
  }
  return new Promise<boolean>((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "cd-confirm";
    overlay.setAttribute("data-cd-confirm", "");

    const card = document.createElement("div");
    card.className = "cd-confirm__card";
    card.setAttribute("role", "alertdialog");
    card.setAttribute("aria-modal", "true");

    const title = document.createElement("div");
    title.className = "cd-confirm__title";
    title.textContent = options.title;

    const message = document.createElement("div");
    message.className = "cd-confirm__message";
    message.textContent = options.message;

    const actions = document.createElement("div");
    actions.className = "cd-confirm__actions";

    const cancel = document.createElement("button");
    cancel.className = "cd-button cd-button--outline";
    cancel.textContent = options.cancelLabel ?? "Cancel";
    cancel.style.height = "36px";
    cancel.style.padding = "0 12px";

    const confirm = document.createElement("button");
    confirm.className = options.danger ? "cd-button cd-button--danger" : "cd-button";
    confirm.textContent = options.confirmLabel ?? "Confirm";
    confirm.style.height = "36px";
    confirm.style.padding = "0 12px";

    actions.append(cancel, confirm);
    card.append(title, message, actions);

    const close = (result: boolean) => {
      document.removeEventListener("keydown", onKey);
      overlay.remove();
      resolve(result);
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(false);
      }
    };

    cancel.onclick = () => close(false);
    confirm.onclick = () => close(true);
    overlay.onclick = (event) => {
      if (event.target === overlay) close(false);
    };
    document.addEventListener("keydown", onKey);
    overlay.appendChild(card);
    host.shadowRoot!.appendChild(overlay);
    confirm.focus();
  });
}

function globalConfirmFallback(options: ConfirmOptions): boolean {
  if (typeof window === "undefined") return false;
  return window.confirm(`${options.title}\n\n${options.message}`);
}

function getCurrentShadowHost(): HTMLElement | null {
  const root = document.getElementById("circledrop-root");
  return root ?? null;
}
