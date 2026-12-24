export function sendTo(socket: WebSocket, message: string): boolean {
  try {
    socket.send(message);
    return true;
  } catch (error: unknown) {
    console.error("Could not send to a socket:", error);
    return false;
  }
}

// 1005 and 1006 only describe how a connection ended; they cannot be sent.
export function closeSocket(ws: WebSocket, code: number, reason: string) {
  try {
    ws.close(code === 1005 || code === 1006 ? 1000 : code, reason);
  } catch {
    // The runtime already finished the closing handshake.
  }
}
