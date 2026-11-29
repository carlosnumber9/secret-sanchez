const destinations = new Map([
  ["/inicio", "/"], ["/sorteo", "/"], ["/envios", "/"], ["/ediciones", "/"],
  ["/ediciones/nueva", "/?crear-edicion=1"]
]);

export function legacyPageRedirect(pathname: string, method: string) {
  return method === "GET" || method === "HEAD" ? destinations.get(pathname) : undefined;
}
