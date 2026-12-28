import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Platform, View } from "react-native";
import { Pulse } from "./loading";

export function ChloeWait({ text }: { text: string }) {
  return (
    <View style={{ paddingVertical: 24 }}>
      <Pulse message={text} />
    </View>
  );
}

export function ChloeFade({
  children,
  gap = 16,
  visible = true,
}: {
  children: React.ReactNode;
  gap?: number;
  visible?: boolean;
}) {
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!visible) {
      opacity.setValue(0);
      return;
    }
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!active) return;
        if (reduced) opacity.setValue(1);
        else
          Animated.timing(opacity, {
            toValue: 1,
            duration: 280,
            useNativeDriver: Platform.OS !== "web",
          }).start();
      })
      .catch(() => opacity.setValue(1));
    return () => {
      active = false;
      opacity.stopAnimation();
    };
  }, [opacity, visible]);
  return <Animated.View style={{ opacity, gap }}>{children}</Animated.View>;
}
