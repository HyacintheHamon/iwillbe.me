import React, { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { ArrowDownIcon } from "phosphor-react-native/src/icons/ArrowDown";
import { ExportIcon } from "phosphor-react-native/src/icons/Export";
import { BrandHeader } from "./brand-header";
import { browserContext, display } from "./install-context";
import {
  Body,
  Button,
  C,
  Notice,
  Page,
  Sheet,
  TextButton,
  Title,
  s,
} from "./ui";

type InstallEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
declare global {
  interface Window {
    iwillbeInstall?: InstallEvent;
    iwillbeInstalled?: boolean;
  }
}

function useInstall() {
  const [context, setContext] = useState(browserContext);
  const [prompt, setPrompt] = useState(() =>
    Platform.OS === "web" && typeof window !== "undefined"
      ? window.iwillbeInstall
      : undefined,
  );
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const mode = window.matchMedia(display);
    const refresh = () => {
      setContext(browserContext());
      setPrompt(window.iwillbeInstall);
    };
    refresh();
    window.addEventListener("appinstalled", refresh);
    window.addEventListener("beforeinstallprompt", refresh);
    mode.addEventListener("change", refresh);
    return () => {
      window.removeEventListener("appinstalled", refresh);
      window.removeEventListener("beforeinstallprompt", refresh);
      mode.removeEventListener("change", refresh);
    };
  }, []);
  const [instructions, setInstructions] = useState(false);
  const [notice, setNotice] = useState("");
  const add = async () => {
    const event = window.iwillbeInstall;
    if (context.apple || context.embedded || !event) {
      setInstructions(true);
      return;
    }
    window.iwillbeInstall = undefined;
    setPrompt(undefined);
    try {
      await event.prompt();
      if ((await event.userChoice).outcome === "accepted") {
        window.iwillbeInstalled = true;
        setContext(browserContext());
      }
    } catch {
      setInstructions(true);
    }
  };
  const copy = async () => {
    // Never copy an authentication callback, session token or personal route.
    const link = window.location.origin + "/";
    try {
      await navigator.clipboard.writeText(link);
      setNotice("Link copied.");
    } catch {
      setNotice(link);
    }
  };
  const browserHelp = (
    <>
      <Title>
        {context.apple ? "Open in Safari to finish setup" : "Open in Chrome"}
      </Title>
      <Body>Copy the link and paste it into your browser.</Body>
      <Button label="Copy link" onPress={copy} />
      <Notice text={notice} />
    </>
  );
  const sheet = (
    <Sheet
      open={instructions}
      onClose={() => setInstructions(false)}
      title="Add to home screen"
    >
      {context.embedded ? (
        browserHelp
      ) : context.apple ? (
        <>
          <View style={s.row}>
            <ExportIcon size={28} color={C.gold} />
            <Body>Tap Share</Body>
          </View>
          <Body>Tap Add to Home Screen</Body>
          <View style={{ alignItems: "center" }}>
            <ArrowDownIcon size={42} color={C.gold} />
          </View>
        </>
      ) : (
        <>
          <Body>
            Open the browser menu and tap Add to Home screen or Install app.
          </Body>
          {prompt && (
            <Button label="Add iwillbe.me to your phone" onPress={add} />
          )}
        </>
      )}
    </Sheet>
  );
  return { context, add, sheet, browserHelp, prompt };
}

export function InstallRow() {
  const { context, add, sheet } = useInstall();
  if (context.standalone) return null;
  return (
    <>
      <TextButton label="Add to home screen" onPress={add} />
      {sheet}
    </>
  );
}

export function BeforeOnboarding({ children }: { children: React.ReactNode }) {
  const { context, add, sheet, browserHelp, prompt } = useInstall();
  const [later, setLater] = useState(false);
  if (
    context.standalone ||
    later ||
    !(context.apple || context.android || context.embedded)
  )
    return children;
  return (
    <Page header={<BrandHeader />}>
      <View style={[s.card, { gap: 20 }]}>
        {context.embedded ? (
          browserHelp
        ) : (
          <>
            <Title>Add to home screen</Title>
            <Body>
              Put iwillbe.me on your home screen so it&apos;s one tap each
              morning and night.
            </Body>
            <Button
              label={
                context.android && prompt
                  ? "Add iwillbe.me to your phone"
                  : "Add it"
              }
              onPress={add}
            />
          </>
        )}
        <TextButton label="Later" onPress={() => setLater(true)} />
      </View>
      {sheet}
    </Page>
  );
}
