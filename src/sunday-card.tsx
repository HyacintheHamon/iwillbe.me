import React from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { Body, Button, C, F, s } from "./ui";

export function SundayCard({ afterNight = false }: { afterNight?: boolean }) {
  return (
    <View
      style={[
        s.card,
        { backgroundColor: C.soft, borderRadius: 24, gap: 16, padding: 20 },
      ]}
    >
      <Body style={{ fontFamily: F.bold, fontSize: 23, lineHeight: 30 }}>
        It’s Sunday. Time for your weekly review (about 10 minutes).
      </Body>
      <Button
        label="Start my Sunday review"
        onPress={() =>
          router.push({
            pathname: "/rhythms",
            params: {
              mode: "sunday",
              ...(afterNight ? { afterNight: "1" } : {}),
            },
          })
        }
      />
    </View>
  );
}
