import React, { useLayoutEffect, useRef, useState } from "react";
import { Platform, TextInput, type TextInputProps } from "react-native";
import { C, F } from "./ui";

const MIN_HEIGHT = 44;
const LINE_HEIGHT = 25;
const MAX_HEIGHT = LINE_HEIGHT * 6 + 16;
const fit = (height: number) =>
  Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, height));

/** Measure the wrapped value on edits, programmatic fills and viewport changes. */
export function GrowingInput(props: TextInputProps) {
  const ref = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [height, setHeight] = useState(MIN_HEIGHT);
  useLayoutEffect(() => {
    if (Platform.OS !== "web") return;
    const field = ref.current as unknown as HTMLTextAreaElement | null;
    if (!field) return;
    const resize = () => {
      field.style.height = "0px";
      const content = field.scrollHeight;
      field.style.height = fit(content) + "px";
      field.style.overflowY = content > MAX_HEIGHT ? "auto" : "hidden";
    };
    resize();
    let width = field.clientWidth;
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            if (width === field.clientWidth) return;
            width = field.clientWidth;
            resize();
          });
    observer?.observe(field);
    return () => observer?.disconnect();
  }, [props.value]);
  return (
    <TextInput
      {...props}
      ref={ref}
      multiline
      numberOfLines={1}
      placeholderTextColor={C.muted}
      onContentSizeChange={
        Platform.OS === "web"
          ? undefined
          : (event) => setHeight(fit(event.nativeEvent.contentSize.height))
      }
      scrollEnabled={Platform.OS === "web" || height >= MAX_HEIGHT}
      style={[
        {
          color: C.ink,
          fontFamily: F.sans,
          fontSize: 18,
          lineHeight: LINE_HEIGHT,
          paddingVertical: 8,
          height,
          width: "100%",
          textAlignVertical: "top",
        },
        props.style,
      ]}
    />
  );
}
