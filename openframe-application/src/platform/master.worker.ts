// The socket a master's frames leave by (desktop.ts), off the page's own
// thread: a socket is fed a little at a time by the thread that opened it,
// and it stood still while the page drew and read the next frame (ADR-175).

export type ToSocket = { open: string } | { send: string | Uint8Array<ArrayBuffer> } | { close: true };
/** An answer comes with the memory of the message it is for. */
export type FromSocket = { opened: true } | { answer: string; memory?: Uint8Array<ArrayBuffer> } | { closed: true };

const post = (m: FromSocket, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);
const sent: (Uint8Array<ArrayBuffer> | undefined)[] = [];
let ws: WebSocket;

self.onmessage = ({ data }: MessageEvent<ToSocket>) => {
  if ("open" in data) {
    ws = new WebSocket(data.open);
    ws.onopen = () => post({ opened: true });
    ws.onclose = () => post({ closed: true });
    ws.onmessage = ({ data: answer }: MessageEvent<string>) => {
      const memory = answer.startsWith("error: ") ? undefined : sent.shift();
      post({ answer, memory }, memory ? [memory.buffer] : []);
    };
  } else if ("send" in data) {
    sent.push(typeof data.send === "string" ? undefined : data.send);
    ws.send(data.send);
  } else ws.close();
};
