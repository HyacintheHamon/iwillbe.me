import React, { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { usePractice } from "./practice";
import { entryInput, interestState, type Entry } from "./journey";
import { useAction } from "./use-action";
import { useToday } from "./use-today";
import { loopsFor, trailHistory, nextLoop } from "./loops";
import { chooseStep } from "./loop-service";
import { Compass, Horizon, TrailBend, LoopTree } from "./trail-art";
import {
  Body,
  Button,
  C,
  F,
  Field,
  Notice,
  Page,
  Sheet,
  TopBar,
  s,
} from "./ui";

export function Trail({
  onBack,
  onOpen,
}: {
  onBack: () => void;
  onOpen: (interest?: Entry) => void;
}) {
  const { data, putEntry } = usePractice();
  const day = useToday();
  const action = useAction();
  const [milestone, setMilestone] = useState(false);
  const [text, setText] = useState("");
  const { touches, marks, flags } = trailHistory(data, day);
  const loops = loopsFor(data);
  const current = data.intentions.find((i) => i.day === day);
  const mine = loops.find(
    (l) =>
      l.plan?.steps.some((s) => s.id === current?.loop_step_id) ||
      l.previous?.meta.loop?.steps.some((s) => s.id === current?.loop_step_id),
  );
  const next = nextLoop(data, day, loops);
  const step = next?.plan?.steps[next.current];
  const ordered = mine ? [mine, ...loops.filter((l) => l !== mine)] : loops;
  const rows = Math.max(
    loops.length,
    flags.length,
    Math.ceil(marks.length / 16),
    1,
  );
  const footprints = marks.slice().reverse();
  return (
    <Page
      header={
        <TopBar
          title="Heading toward my why"
          onBack={onBack}
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="My why"
              onPress={() => router.push("/why")}
            >
              <Compass />
            </Pressable>
          }
        />
      }
      contentStyle={{
        padding: 0,
        paddingBottom: 0,
        gap: 0,
        backgroundColor: "#D9D99B",
      }}
      footer={
        <View style={{ gap: 6 }}>
          <View style={[s.row, { justifyContent: "space-between" }]}>
            <Body style={{ fontSize: 13 }}>
              {marks.length} {marks.length === 1 ? "day" : "days"} walked
            </Body>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mark a milestone"
              onPress={() => setMilestone(true)}
              style={{ paddingVertical: 8 }}
            >
              <Body
                style={{ fontFamily: F.strong, fontSize: 13, color: C.gold }}
              >
                + Mark a milestone
              </Body>
            </Pressable>
          </View>
          {next && step ? (
            <View style={{ gap: 6 }}>
              <Body style={small}>Next on your {next.interest.title} loop</Body>
              <Body
                style={{
                  textAlign: "center",
                  fontFamily: F.strong,
                  fontSize: 16,
                  lineHeight: 21,
                }}
                numberOfLines={3}
              >
                {step.text}
                {step.minutes ? " · " + step.minutes + " min" : ""}
              </Body>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Make it today’s focus"
                style={[s.button, { backgroundColor: C.ink, minHeight: 48 }]}
                onPress={() => chooseStep(step)}
              >
                <Body style={{ color: C.white, fontFamily: F.strong }}>
                  Make it today’s focus
                </Body>
              </Pressable>
            </View>
          ) : (
            <Button
              compact
              secondary
              label={loops.length ? "Choose a loop" : "Add an interest"}
              onPress={() => onOpen(loops[0]?.interest)}
            />
          )}
        </View>
      }
    >
      <View
        style={{
          minHeight: 202,
          paddingHorizontal: 8,
          paddingBottom: 62,
          paddingTop: 6,
        }}
      >
        <View style={StyleSheet.absoluteFill}>
          <Horizon />
        </View>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "center",
            rowGap: 10,
          }}
        >
          {touches.map(({ label, hits }, index) => (
            <View
              key={label}
              style={{
                width: index < 4 ? "25%" : "30%",
                alignItems: "center",
                gap: 3,
              }}
            >
              <Body style={{ ...small, fontFamily: F.strong }}>{label}</Body>
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: "#FFD67788",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    opacity: 0.22 + 0.78 * (1 - Math.exp(-hits / 2)),
                    backgroundColor: "#F59304",
                  }}
                />
              </View>
            </View>
          ))}
        </View>
      </View>
      {Array.from({ length: rows }, (_, index) => {
        const loop = ordered[index];
        const flag = flags[index];
        const left = index % 2 === 0;
        const at = Math.floor((index * marks.length) / rows);
        const end = Math.floor(((index + 1) * marks.length) / rows);
        const isMine = !!mine && mine === loop;
        const selected =
          loop?.plan?.steps.findIndex((s) => s.id === current?.loop_step_id) ??
          -1;
        const position = selected >= 0 ? selected : loop?.current || 0;
        const angle =
          Math.PI *
          (0.03 +
            (0.94 * position) /
              (Math.max(4, loop?.plan?.steps.length || 5) - 1));
        return (
          <View key={index} style={{ height: flag ? 202 : 162 }}>
            <View style={StyleSheet.absoluteFill}>
              <TrailBend
                row={index}
                marks={footprints.slice(at, end).map((m) => m.orange)}
              />
            </View>
            {loop && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={"Open " + loop.interest.title + " loop"}
                onPress={() => onOpen(loop.interest)}
                style={{
                  position: "absolute",
                  top: 4,
                  ...(left ? { left: "3%" } : { right: "3%" }),
                  width: "49%",
                  alignItems: "center",
                }}
              >
                <View style={{ width: 152, height: 121 }}>
                  <LoopTree
                    size={152}
                    stage={interestState(data, loop.interest)}
                    walked={loop.current}
                    finished={loop.number - 1}
                    count={loop.plan?.steps.length}
                    you={isMine}
                    here={position}
                  />
                  {isMine && (
                    <View
                      style={[
                        styles.you,
                        {
                          left: 76 - 63 * Math.cos(angle) - 20,
                          top: 56 + 19 * Math.sin(angle),
                        },
                      ]}
                    >
                      <Body style={small}>You</Body>
                    </View>
                  )}
                </View>
                <View style={styles.label}>
                  <Body
                    style={{ ...small, fontFamily: F.strong }}
                    numberOfLines={2}
                  >
                    {loop.interest.title}
                  </Body>
                </View>
              </Pressable>
            )}
            {index === 0 && !mine && (
              <View
                style={{
                  position: "absolute",
                  top: "33%",
                  left: "85%",
                  marginLeft: -20,
                  gap: 4,
                  alignItems: "center",
                }}
              >
                <View style={styles.you}>
                  <Body style={small}>You</Body>
                </View>
                <View
                  style={{
                    width: 17,
                    height: 17,
                    borderRadius: 10,
                    backgroundColor: C.gold,
                    borderWidth: 2,
                    borderColor: "white",
                  }}
                />
              </View>
            )}
            {flag && (
              <View
                style={{
                  position: "absolute",
                  bottom: 12,
                  ...(left ? { right: "4%" } : { left: "4%" }),
                  width: "37%",
                  borderLeftWidth: 3,
                  borderColor: "#9B6340",
                  paddingBottom: 15,
                }}
              >
                <Body
                  style={{
                    fontSize: 13,
                    lineHeight: 17,
                    fontFamily: F.strong,
                    backgroundColor: "#FFF2C9",
                    padding: 6,
                    borderTopRightRadius: 12,
                    borderBottomRightRadius: 12,
                  }}
                >
                  {flag.body}
                </Body>
              </View>
            )}
          </View>
        );
      })}
      <Sheet
        open={milestone}
        title="Mark a milestone"
        onClose={() => setMilestone(false)}
      >
        <Field
          label="What do you want to remember?"
          value={text}
          placeholder="First game night"
          onChangeText={setText}
          maxLength={54}
        />
        <Button
          label="Place my flag"
          loading={action.busy}
          disabled={!text.trim()}
          onPress={() =>
            action.run(async () => {
              await putEntry(
                entryInput("event", "Trail milestone", {
                  body: text.trim(),
                  source: "My trail",
                  meta: { completed_day: day },
                }),
              );
              setText("");
              setMilestone(false);
            })
          }
        />
        <Notice tone="error" text={action.error} />
      </Sheet>
    </Page>
  );
}
const small = { fontSize: 13, lineHeight: 17, textAlign: "center" } as const;
const styles = StyleSheet.create({
  label: {
    backgroundColor: "#FFFBEB",
    borderRadius: 13,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  you: {
    borderRadius: 12,
    paddingVertical: 2,
    backgroundColor: "white",
    width: 40,
  },
});
