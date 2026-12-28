import { createApp } from "./app.js";

const PORT = Number(process.env.PORT || 4100);
const app = createApp();

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Upper Room DFW API running on http://0.0.0.0:${PORT} (PWA at /mobile/)`);
});
