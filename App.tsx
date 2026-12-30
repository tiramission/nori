import { mount } from "nsh";
import { Window } from "nsh/desktop";
import { Term, TerminalSurface } from "nori-native";

function Probe() {
  return (
    <View style={{ flex: 1 }}>
      <Text>{Term.appVersion()}</Text>
      <TerminalSurface sessionId={0} style={{ flex: 1 }} />
    </View>
  );
}

mount(() => (
  <Window id="main" title="Nori">
    <Probe />
  </Window>
));
