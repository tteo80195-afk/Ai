// Helpers shared by the chat page and the setup page.

const PASSWORD_KEY = "trijule.password";

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// fetch() that sends the access password, asking for it when needed.
export async function api(path, options = {}) {
  for (;;) {
    const password = localStorage.getItem(PASSWORD_KEY);
    const response = await fetch(path, {
      ...options,
      headers: {
        ...options.headers,
        ...(password ? { Authorization: `Bearer ${password}` } : {}),
      },
    });
    if (response.status !== 401) return response;
    const entered = window.prompt("Įveskite Trijulės slaptažodį:");
    if (!entered) throw new Error("Reikalingas slaptažodis.");
    localStorage.setItem(PASSWORD_KEY, entered);
  }
}

export function usd(amount) {
  const digits = amount < 0.1 ? 4 : 2;
  return `${amount.toLocaleString("lt-LT", { minimumFractionDigits: digits, maximumFractionDigits: digits })} USD`;
}
