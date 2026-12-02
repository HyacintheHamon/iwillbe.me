import React, { useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { C, F, Body, s } from "./ui";
import { Wordmark } from "./brand-header";

export type WheelItem = { id: string; label: string; priority?: boolean };

/** Measure with the actual font on native and web. Long custom labels can wrap at 24px. */
export function ScrollWheel({
  items,
  value,
  onChange,
  label,
  hint,
}: {
  items: WheelItem[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  hint?: string;
}) {
  const [width, setWidth] = useState(0);
  const [metrics, setMetrics] = useState<Record<string, number>>({});
  const measure = (key: string, size: number) =>
    setMetrics((previous) =>
      previous[key] === size ? previous : { ...previous, [key]: size },
    );
  const row = !hint
    ? 34
    : Math.max(
        38,
        ...items.map(
          (item) => (metrics[`height:${width}:${item.label}`] || 0) + 2,
        ),
      );
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const count = items.length;
  const centre =
    count * 2 +
    Math.max(
      0,
      items.findIndex((item) => item.id === value),
    );
  const key = JSON.stringify([items.map((item) => item.id), value, row]);
  const [position, setPosition] = useState({ key, index: centre });
  const visible = position.key === key ? position.index : centre;
  useEffect(() => {
    ref.current?.scrollTo({
      y: Math.max(0, centre - 2) * row,
      animated: false,
    });
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [key, centre, row]);
  const choose = (index: number) => {
    if (!count) return;
    if (timer.current) clearTimeout(timer.current);
    const original = index % count;
    const target = count * 2 + original;
    setPosition({ key, index: target });
    ref.current?.scrollTo({ y: (target - 2) * row, animated: false });
    if (items[original].id !== value) onChange(items[original].id);
  };
  const indexAt = (y: number) =>
    Math.max(2, Math.min(count * 5 - 3, Math.round(y / row) + 2));
  const later = (y: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => choose(indexAt(y)), 140);
  };
  const wheel = (
    <View
      accessibilityLabel={label}
      style={{ height: row * 5, overflow: "hidden" }}
      onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width))}
    >
      {hint && (
        <View
          pointerEvents="none"
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ position: "absolute", opacity: 0, width: "100%" }}
        >
          {items.map((item) => (
            <React.Fragment key={item.id}>
              <View style={{ width: 12000, alignItems: "flex-start" }}>
                <Text
                  style={{ fontFamily: F.bold, fontSize: 32 }}
                  onLayout={(e) =>
                    measure(
                      `width:${item.label}`,
                      Math.ceil(e.nativeEvent.layout.width),
                    )
                  }
                >
                  {item.label}
                </Text>
              </View>
              <Text
                style={{ fontFamily: F.bold, fontSize: 24, lineHeight: 29 }}
                onLayout={(e) =>
                  measure(
                    `height:${width}:${item.label}`,
                    Math.ceil(e.nativeEvent.layout.height),
                  )
                }
              >
                {item.label}
              </Text>
            </React.Fragment>
          ))}
        </View>
      )}
      <ScrollView
        ref={ref}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={row}
        decelerationRate="fast"
        scrollEventThrottle={16}
        contentOffset={{ x: 0, y: Math.max(0, centre - 2) * row }}
        onMomentumScrollBegin={() => {
          if (timer.current) clearTimeout(timer.current);
        }}
        onMomentumScrollEnd={(e) =>
          choose(indexAt(e.nativeEvent.contentOffset.y))
        }
        onScrollEndDrag={(e) => later(e.nativeEvent.contentOffset.y)}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y;
          setPosition({ key, index: indexAt(y) });
          if (Platform.OS === "web") later(y);
        }}
      >
        {Array.from({ length: count * 5 }, (_, index) => {
          const item = items[index % count];
          const distance = Math.abs(index - visible);
          const original = index >= count * 2 && index < count * 3;
          const max =
            distance === 0 ? (hint ? 32 : 26) : distance === 1 ? 22 : 17;
          const fit = Math.floor(
            (32 * (width - 1)) / (metrics[`width:${item.label}`] || width || 1),
          );
          const size = Math.max(Math.min(max, fit), distance === 0 ? 24 : 14);
          return (
            <Pressable
              key={index}
              accessibilityRole="button"
              accessibilityLabel={`${label}: ${item.label}`}
              accessible={original}
              accessibilityElementsHidden={!original}
              importantForAccessibility={
                original ? "yes" : "no-hide-descendants"
              }
              {...(Platform.OS === "web"
                ? {
                    "aria-hidden": !original,
                    "aria-pressed": original && index === centre,
                    tabIndex: original ? 0 : -1,
                  }
                : {})}
              accessibilityState={{ selected: original && index === centre }}
              onPress={() => choose(index)}
              style={{ height: row, justifyContent: "center" }}
            >
              <Text
                style={{
                  fontFamily: distance === 0 ? F.bold : F.medium,
                  fontSize: size,
                  lineHeight: Math.ceil(size * 1.2),
                  color: item.priority || (!hint && !distance) ? C.gold : C.ink,
                  opacity: distance === 0 ? 1 : distance === 1 ? 0.52 : 0.3,
                }}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
  if (!hint) return wheel;
  return (
    <View style={{ gap: 10 }}>
      <Wordmark short style={{ fontSize: 34, letterSpacing: -1.3 }} />
      <View
        style={[s.card, { paddingHorizontal: 16, paddingVertical: 10, gap: 2 }]}
      >
        <Body style={{ color: C.muted, fontSize: 14, lineHeight: 20 }}>
          {hint}
        </Body>
        {wheel}
      </View>
    </View>
  );
}
