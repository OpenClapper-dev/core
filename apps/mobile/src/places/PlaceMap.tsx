import { useMemo } from "react";
import { Text, View } from "react-native";
import type { FileRec } from "../api";
import { useDefinitions } from "../media/library";
import { useNames, useValues } from "../media/values";
import { isOfflineMode, useOnline } from "../net";
import { Block, Icon, makeStyles, RADIUS, SectionLabel, type } from "../ui";
import { MapWeb } from "./MapWeb";
import { positionOf } from "./position";

/**
 * Where a location is, on a small map in its form (#597); nothing without a position. It stands still: a finger on it
 * scrolls the form. It follows a position typed below at once, and needs a connection for the map itself.
 */
export function PlaceMap({ f }: { f: FileRec }) {
  const s = useStyles();
  const defs = useDefinitions(), values = useValues(f.id), name = useNames().label(f);
  const online = useOnline() && !isOfflineMode();
  const pos = positionOf({ values }, defs);
  const pins = useMemo(() => (pos ? [{ id: f.id, name, lat: pos.lat, lng: pos.lng }] : []), [f.id, name, pos?.lat, pos?.lng]);
  if (!pos) return null;
  return (
    <Block>
      <SectionLabel>On the map</SectionLabel>
      <View style={s.map} pointerEvents="none" accessible accessibilityLabel={`Map with ${name}`}>
        {online ? <MapWeb pins={pins} still /> : <View style={s.none}><Icon name="cloud-off" /><Text style={s.text}>The map needs a connection.</Text></View>}
      </View>
    </Block>
  );
}

const useStyles = makeStyles((c) => ({
  map: { height: 220, borderRadius: RADIUS.sm, overflow: "hidden", borderWidth: 1, borderColor: c.borderSubtle, backgroundColor: c.surfaceSunken },
  none: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  text: { ...type("small"), color: c.textDim },
}));
