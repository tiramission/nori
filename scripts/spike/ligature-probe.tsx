import { Canvas, mount } from "nsh";
import { Term } from "nori-native";

const FONTS = ["14px Consolas", "14px Cascadia Code", "14px Cascadia Mono", "14px JetBrains Mono"];
const SAMPLES = ["=", "==", "===", ">", "->", "=>", "!=", "==>", "|", "│", "a", "ab", "abc", "/*", "*/", "&&", ":::"];

let wrote = false;

function Probe() {
  return (
    <Canvas
      style={{ width: 600, height: 200, backgroundColor: "#101216" }}
      draw={(cx) => {
        if (wrote) return;
        wrote = true;
        const out: Record<string, unknown> = {};
        for (const font of FONTS) {
          cx.font = font;
          const widths: Record<string, number> = {};
          for (const s of SAMPLES) widths[s] = Number(cx.measureText(s).width.toFixed(3));
          const one = cx.measureText("=").width;
          const oneM = cx.measureText("M").width;
          out[font] = {
            cellWidth: Number(one.toFixed(3)),
            cellWidthM: Number(oneM.toFixed(3)),
            widths,
            ratioToCells: Object.fromEntries(
              SAMPLES.map((s) => [s, Number((widths[s] / (one * [...s].length)).toFixed(4))])
            ),
          };
        }
        Term.bridgeFileWrite("C:/dev/nori-spike-ligature.json", JSON.stringify(out, null, 2));
      }}
    />
  );
}

mount(() => <Probe />);
