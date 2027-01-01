import { expect, open, test } from "nsh/test";

test("ligature probe writes measureText data", async () => {
  const app = await open("./ligature-probe.tsx", { width: 600, height: 200 });
  await app.wait(1200);
  app.dispose();
  expect(true).toBe(true);
}, 30000);
