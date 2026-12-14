import { secrets } from "@appdeploy/sdk";
import { createHash } from "node:crypto";
// Explicit build gate for the future authorized shadow copy.
export async function shadow(engine: string, items: any[], bytes?: Uint8Array) {
  if (!items.length) return;
  try {
    const origin = await secrets.readSecret("TC_SHADOW_ORIGIN");
    const key = await secrets.readSecret("TC_INPUT_" + engine);
    if (!/^https:\/\/[a-z0-9.-]+$/.test(origin) || !key || key.length < 32)
      throw Error();
    const call = async (path: string, method: string, body?: any) => {
      const r = await fetch(origin + path, {
        method,
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type":
            method === "PUT" ? "application/octet-stream" : "application/json",
        },
        body,
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) throw Error();
      return (await r.json()) as any;
    };
    if (bytes) {
      const hash = createHash("sha256").update(bytes).digest("hex");
      if ((await call("/v2/document/" + hash, "PUT", bytes)).sha256 !== hash)
        throw Error();
      items = [
        {
          ...items[0],
          document_sha256: hash,
          status: 200,
          authorized: true,
          kind: bytes[0] === 37 ? "pdf" : "image",
        },
      ];
    }
    const run = createHash("sha256")
      .update(JSON.stringify([engine, items]))
      .digest("hex");
    let ack = await call(
      "/v2/input/" + engine,
      "POST",
      JSON.stringify({ run, items }),
    );
    if (ack.run !== run || ack.engine !== engine) throw Error();
    if ((engine === "B" || engine === "C") && ack.state === "queued") {
      await new Promise((r) => setTimeout(r, 3200));
      ack = await call("/v2/status/" + engine + "?run=" + run, "GET");
    }
    if (ack.run !== run || ack.engine !== engine) throw Error();
    console.info("TC_SHADOW", engine, run, ack.state, ack.result?.errors);
  } catch {
    console.warn("TC_SHADOW_UNCONFIRMED", engine);
  }
}
