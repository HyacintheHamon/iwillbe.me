import React from "react";
import { Text, View, type TextStyle } from "react-native";
import { C, F, s } from "./ui";

export function Wordmark({
  short = false,
  style,
}: {
  short?: boolean;
  style?: TextStyle;
}) {
  return (
    <Text
      accessibilityLabel={short ? "iwillbe." : "iwillbe.me"}
      style={[{ fontFamily: F.bold, fontSize: 22, color: C.ink }, style]}
    >
      iwillbe<Text style={{ color: C.gold }}>.</Text>
      {short ? "" : "me"}
    </Text>
  );
}

/** Shared across Today, My map and Me; the day pill belongs to Today only. */
export function BrandHeader({ right }: { right?: React.ReactNode }) {
  return (
    <View
      style={[
        s.row,
        {
          justifyContent: "space-between",
          paddingHorizontal: 16,
          height: 58,
        },
      ]}
    >
      <Wordmark />
      {right}
    </View>
  );
}
