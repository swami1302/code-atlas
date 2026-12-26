"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

const THEMES = [
  { value: "system", label: "Match system", Icon: Monitor },
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
];

const never = () => () => {};

/** Match system, Light or Dark. Arrow keys move between them, like any radio group. */
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  // The choice is saved in the browser, so the server can't know it: nothing is
  // selected until React runs here. Selecting one earlier is a hydration error.
  const inBrowser = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

  return (
    <RadioGroup
      aria-label="Theme"
      value={inBrowser ? (theme ?? "") : ""}
      onValueChange={setTheme}
      className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-input p-0.5"
    >
      {THEMES.map(({ value, label, Icon }) => (
        <Radio.Root
          key={value}
          value={value}
          aria-label={label}
          title={label}
          className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:text-foreground aria-checked:bg-muted aria-checked:text-foreground"
        >
          <Icon className="size-3.5" />
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}
