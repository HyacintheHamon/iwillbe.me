import React, { useEffect, useState } from "react";
import { Animated, Platform, Text, View } from "react-native";
import { Body, Button, C } from "./ui";
import { Wordmark } from "./brand-header";

export function Pulse({ message }: { message?: string }) {
  const [pulse] = useState(() => new Animated.Value(0.35));
  useEffect(() => {
    const animate = (toValue: number) =>
      Animated.timing(pulse, {
        toValue,
        duration: 900,
        useNativeDriver: Platform.OS !== "web",
      });
    const loop = Animated.loop(Animated.sequence([animate(1), animate(0.35)]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <View
      style={{ gap: 14, alignItems: "center" }}
      accessibilityLiveRegion="polite"
    >
      <Animated.View
        style={{
          width: 11,
          height: 11,
          borderRadius: 6,
          backgroundColor: C.gold,
          opacity: pulse,
        }}
      />
      {!!message && (
        <Body style={{ textAlign: "center", color: C.muted }}>{message}</Body>
      )}
    </View>
  );
}

export function Startup({
  failed = false,
  onRetry,
}: {
  failed?: boolean;
  onRetry?: () => void;
}) {
  const [timeout, setTimeoutReached] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setTimeoutReached(true), 18000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View
      style={{
        flex: 1,
        padding: 28,
        alignItems: "center",
        justifyContent: "center",
        gap: 22,
        backgroundColor: C.paper,
      }}
    >
      <Wordmark style={{ fontWeight: "800", fontSize: 31 }} />
      {failed || timeout ? (
        <>
          <Text style={{ color: C.ink, fontSize: 16, textAlign: "center" }}>
            We couldn&apos;t load your day.
          </Text>
          <Button
            label="Try again"
            onPress={() => {
              if (Platform.OS === "web") window.location.reload();
              else onRetry?.();
            }}
          />
        </>
      ) : (
        <Pulse />
      )}
    </View>
  );
}
