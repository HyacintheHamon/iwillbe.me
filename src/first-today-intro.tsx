import React, { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useFocusEffect } from "expo-router";
import { usePractice } from "./practice";
import { entryInput } from "./journey";
import { onboardingSchedule } from "./onboarding-followups";
import { useToday } from "./use-today";
import { ChloeFade, ChloeWait } from "./chloe-wait";
import { supabase } from "./supabase";
import { Body, Button, C, Field, TextButton, s } from "./ui";
import { SupportNotice } from "./support";

type FirstRead = { read: string; idea: string; support_level?: number };
async function firstRead(
  previous?: string,
  correction?: string,
): Promise<FirstRead> {
  const { data, error } = await supabase.functions.invoke("chloe", {
    body: { action: "round2_first_read", previous, correction },
    signal: AbortSignal.timeout(35_000),
  });
  if (data?.support_level >= 2) return data;
  if (error || !data?.read || !data?.idea) throw new Error("Read unavailable");
  return data;
}

export function FirstTodayIntro({
  onIdea,
}: {
  onIdea: (text: string) => void;
}) {
  const { data, session, putEntry } = usePractice();
  const day = useToday();
  const owner = session?.user.id;
  const [visibleDay, setVisibleDay] = useState("");
  const marker = data.entries.find(
    (entry) =>
      entry.kind === "preferences" && entry.title === "Chloe introduction",
  );
  const first =
    !!owner &&
    data.profile.onboarded &&
    onboardingSchedule(data)?.meta.completed_day === day &&
    !marker?.meta.intro_shown &&
    !data.intentions.length;
  const latest = useRef({ first, marker, putEntry });
  useEffect(() => {
    latest.current = { first, marker, putEntry };
  }, [first, marker, putEntry]);
  const marked = useRef<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      const current = latest.current;
      if (!current.first || !owner) return;
      if (marked.current !== owner) {
        marked.current = owner;
        void current
          .putEntry(
            entryInput("preferences", "Chloe introduction", {
              ...current.marker,
              meta: { ...current.marker?.meta, intro_shown: true },
            }),
          )
          .catch(() => {
            marked.current = null;
          });
      }
      setVisibleDay(day);
      return () => {
        setVisibleDay("");
        onIdea("");
      };
    }, [owner, day, onIdea]),
  );
  return visibleDay === day && !data.intentions.length && owner ? (
    <ReadCard key={owner} onIdea={onIdea} />
  ) : null;
}

function ReadCard({ onIdea }: { onIdea: (text: string) => void }) {
  const [result, setResult] = useState<FirstRead | null>(null);
  const [status, setStatus] = useState<
    "loading" | "ready" | "adjust" | "sending" | "accepted" | "failed"
  >("loading");
  const [feedback, setFeedback] = useState("");
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const active = useRef(false);
  const request = useRef<Promise<FirstRead> | null>(null);
  useEffect(() => {
    active.current = true;
    request.current ??= firstRead();
    void request.current
      .then((read) => {
        if (!active.current) return;
        setResult(read);
        setStatus("ready");
      })
      .catch(() => {
        if (active.current) setStatus("failed");
      });
    return () => {
      active.current = false;
    };
  }, [retry]);
  const adjust = async () => {
    if (!feedback.trim() || !result || status !== "adjust") return;
    setStatus("sending");
    setFailed(false);
    try {
      const updated = await firstRead(result.read, feedback.trim());
      if (!active.current) return;
      setResult(updated);
      setStatus("accepted");
      if (updated.idea) onIdea(updated.idea);
    } catch {
      if (!active.current) return;
      setFailed(true);
      setStatus("adjust");
    }
  };
  return (
    <View style={{ gap: 14 }}>
      <Body style={{ color: C.ink }}>
        Hi, I’m Chloe, your sidekick. You’re the hero here. I’ll ask good
        questions and toss you ideas. You do the living.
      </Body>
      <View style={[s.card, { backgroundColor: C.paper, gap: 12 }]}>
        {status === "loading" || status === "sending" ? (
          <ChloeWait text="Give me a few seconds. I’m looking at your answers." />
        ) : status === "failed" ? (
          <>
            <Body>Chloe couldn’t load your first read.</Body>
            <TextButton
              label="Try again"
              onPress={() => {
                request.current = null;
                setStatus("loading");
                setRetry((r) => r + 1);
              }}
            />
          </>
        ) : result && (result.support_level || 0) >= 2 ? (
          <SupportNotice level={result.support_level!} />
        ) : (
          result && (
            <ChloeFade>
              <Body style={{ color: C.ink }}>{result.read}</Body>
              {status === "ready" && (
                <View style={s.wrap}>
                  <Button
                    compact
                    label="That’s me"
                    onPress={() => {
                      onIdea(result.idea);
                      setStatus("accepted");
                    }}
                  />
                  <Button
                    compact
                    secondary
                    label="Not quite"
                    onPress={() => setStatus("adjust")}
                  />
                </View>
              )}
              {status === "adjust" && (
                <>
                  <Field
                    label="What’s closer?"
                    multiline
                    maxLength={700}
                    value={feedback}
                    onChangeText={setFeedback}
                  />
                  {failed && (
                    <Body>Chloe couldn’t adjust your read. Try again.</Body>
                  )}
                  <Button
                    label="Send to Chloe"
                    disabled={!feedback.trim()}
                    onPress={adjust}
                  />
                </>
              )}
            </ChloeFade>
          )
        )}
      </View>
    </View>
  );
}
