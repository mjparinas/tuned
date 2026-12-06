// Tuned's own pop-ups in place of the browser's confirm() and prompt() (docs/decisions/website.md): the same
// centred <dialog> the account and playlist pages use, so they look like the rest of the site, keep the focus inside
// while open, close on Escape or a click outside, and hand the focus back to the button that opened them.
let made = 0;

function element(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
}

/**
 * Asks in a pop-up. With `input` ({ label, value, placeholder, maxLength, empty }) it is a prompt and answers the
 * trimmed text, or null when cancelled; without, a confirm that answers true or false. `danger` makes the button red
 * and starts the focus on Cancel, so Enter alone never deletes anything.
 */
export function ask({ title, text = "", confirm = "OK", cancel = "Cancel", danger = false, input = null }) {
    const id = `ask-${++made}`;
    const opener = document.activeElement;
    const field = input
        ? element("input", {
              id: `${id}-input`,
              type: "text",
              value: input.value ?? "",
              placeholder: input.placeholder ?? "",
              maxLength: input.maxLength ?? 200,
              autocomplete: "off",
          })
        : null;
    const message = element("p", { className: "message", id: `${id}-message` });
    message.setAttribute("role", "status");
    message.setAttribute("aria-live", "polite");
    const no = element("button", { type: "button", className: "quiet", textContent: cancel });
    const yes = element("button", { type: "submit", className: danger ? "danger" : "", textContent: confirm });
    const form = element(
        "form",
        { method: "dialog" },
        element("h2", { id: `${id}-title`, textContent: title }),
        ...(text ? [element("p", { id: `${id}-text`, textContent: text })] : []),
        ...(field ? [element("label", { htmlFor: field.id, textContent: input.label }), field] : []),
        message,
        element("div", { className: "actions end" }, no, yes),
    );
    const dialog = element("dialog", { className: "ask" }, form);
    dialog.setAttribute("aria-labelledby", `${id}-title`);
    if (text) dialog.setAttribute("aria-describedby", `${id}-text`);
    document.body.append(dialog);

    return new Promise((resolve) => {
        let answer = input ? null : false;
        no.onclick = () => dialog.close();
        dialog.addEventListener("click", (event) => {
            if (event.target === dialog) dialog.close();
        });
        form.onsubmit = (event) => {
            event.preventDefault();
            if (field) {
                const value = field.value.trim();
                if (!value && !input.empty) {
                    message.textContent = input.missing ?? "Type something first.";
                    field.setAttribute("aria-invalid", "true");
                    field.focus();
                    return;
                }
                answer = value;
            } else answer = true;
            dialog.close();
        };
        if (field) {
            field.oninput = () => {
                message.textContent = "";
                field.removeAttribute("aria-invalid");
            };
        }
        dialog.addEventListener("close", () => {
            dialog.remove();
            if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
            resolve(answer);
        });
        dialog.showModal();
        (field ?? (danger ? no : yes)).focus();
        if (field) field.select();
    });
}
