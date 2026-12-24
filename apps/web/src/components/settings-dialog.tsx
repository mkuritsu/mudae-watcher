import type { ReactNode } from "react";
import { useId, useLayoutEffect, useRef } from "react";

import { forgetSavedViews } from "../collection/saved-view.ts";
import { forgetLastServer } from "../last-server.ts";
import type { Settings } from "../settings.ts";
import { CARD_SIZES, THEMES, updateSettings, useSettings } from "../settings.ts";
import { isBackdropClick, useModal } from "./dialog.ts";

type SettingsDialogProps = {
  open: boolean;
  onClose: () => void;
};

// Every setting applies at once and is kept in this browser.
export function SettingsDialog({ open, onClose }: SettingsDialogProps) {
  const settings = useSettings();
  const dialogRef = useModal(open);
  const titleId = useId();

  return (
    <dialog
      className="dialog settings-dialog"
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (isBackdropClick(event)) {
          onClose();
        }
      }}
    >
      <div className="dialog__header">
        <h2 className="dialog__title" id={titleId}>
          Settings
        </h2>
        <button className="dialog__close" type="button" aria-label="Close" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div className="settings">
        <ThemeSetting
          theme={settings.theme}
          onChange={(theme) => {
            updateSettings({ theme });
          }}
        />
        <CardSizeSetting
          size={settings.cardSize}
          onChange={(cardSize) => {
            updateSettings({ cardSize });
          }}
        />
        <SwitchSetting
          label="Remember sort and filters"
          checked={settings.saveViews}
          onChange={(saveViews) => {
            updateSettings({ saveViews });
            if (!saveViews) {
              forgetSavedViews();
            }
          }}
        >
          Each collection opens sorted and filtered the way you left it.
        </SwitchSetting>
        <SwitchSetting
          label="Open the last server"
          checked={settings.rememberServer}
          onChange={(rememberServer) => {
            updateSettings({ rememberServer });
            if (!rememberServer) {
              forgetLastServer();
            }
          }}
        >
          Mudae Watcher opens on the server you looked at last, instead of your servers.
        </SwitchSetting>
        <SwitchSetting
          label="Show what’s new"
          checked={settings.changelogPopup}
          onChange={(changelogPopup) => {
            updateSettings({ changelogPopup });
          }}
        >
          The changelog opens by itself when something new was added since your last visit.
        </SwitchSetting>
      </div>
    </dialog>
  );
}

const THEME_OPTIONS = {
  system: {
    label: "System",
    icon: <path d="M4 5h16v11H4zM9 20h6M12 16v4" />,
  },
  light: {
    label: "Light",
    icon: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
      </>
    ),
  },
  dark: {
    label: "Dark",
    icon: <path d="M20 14.2A8 8 0 0 1 9.8 4a8 8 0 1 0 10.2 10.2z" />,
  },
} as const;

type ThemeSettingProps = {
  theme: Settings["theme"];
  onChange: (theme: Settings["theme"]) => void;
};

function ThemeSetting({ theme, onChange }: ThemeSettingProps) {
  const name = useId();

  return (
    <fieldset className="setting setting--theme">
      <legend className="visually-hidden">Theme</legend>
      <span className="setting__label" aria-hidden="true">
        Theme
      </span>
      <div className="theme-picker" data-theme-choice={theme}>
        {THEMES.map((option) => (
          <label className="theme-picker__option" key={option}>
            <input
              className="visually-hidden"
              type="radio"
              name={name}
              value={option}
              checked={option === theme}
              onChange={() => {
                onChange(option);
              }}
            />
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              {THEME_OPTIONS[option].icon}
            </svg>
            {THEME_OPTIONS[option].label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type CardSizeSettingProps = {
  size: number;
  onChange: (size: number) => void;
};

// A stepped slider: one stop per size, with a small and a large card at either end.
function CardSizeSetting({ size, onChange }: CardSizeSettingProps) {
  const inputId = useId();
  const descriptionId = useId();
  const sliderRef = useRef<HTMLDivElement>(null);
  const largest = CARD_SIZES.length - 1;

  useLayoutEffect(() => {
    sliderRef.current?.style.setProperty("--progress", String(size / largest));
  }, [size, largest]);

  return (
    <div className="setting setting--slider">
      <div className="setting__text">
        <span className="setting__heading">
          <label className="setting__label" htmlFor={inputId}>
            Card size
          </label>
          <output className="setting__value" htmlFor={inputId}>
            {CARD_SIZES[size]}
          </output>
        </span>
        <span className="setting__description" id={descriptionId}>
          How big characters are in collections.
        </span>
      </div>
      <div className="size-slider" ref={sliderRef}>
        <CardGlyph className="size-slider__glyph size-slider__glyph--small" />
        <div className="size-slider__rail">
          <input
            className="size-slider__input"
            id={inputId}
            type="range"
            min={0}
            max={largest}
            step={1}
            value={size}
            aria-valuetext={CARD_SIZES[size]}
            aria-describedby={descriptionId}
            onChange={(event) => {
              onChange(event.target.valueAsNumber);
            }}
          />
          <span className="size-slider__stops" aria-hidden="true">
            {CARD_SIZES.map((name, index) => (
              <span
                key={name}
                className="size-slider__stop"
                data-state={index === size ? "current" : index < size ? "passed" : undefined}
              />
            ))}
          </span>
        </div>
        <CardGlyph className="size-slider__glyph size-slider__glyph--large" />
      </div>
    </div>
  );
}

function CardGlyph({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 18 28" aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="16" height="26" rx="3" />
      <path d="M1 19h16" />
    </svg>
  );
}

type SwitchSettingProps = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
};

function SwitchSetting({ label, checked, onChange, children }: SwitchSettingProps) {
  const descriptionId = useId();

  return (
    <label className="setting setting--switch">
      <span className="setting__text">
        <span className="setting__label">{label}</span>
        <span className="setting__description" id={descriptionId}>
          {children}
        </span>
      </span>
      <input
        className="switch"
        type="checkbox"
        role="switch"
        checked={checked}
        aria-describedby={descriptionId}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
    </label>
  );
}
