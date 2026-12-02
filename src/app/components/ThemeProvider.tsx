import { createContext, useContext, useEffect, useState } from "react";

type Theme = "light" | "dark";

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function resolveInitialTheme(): Theme {
  if (typeof window === "undefined") {
    return "dark";
  }

  const isStaging = (import.meta as any).env?.VITE_STAGING_MODE === "1";
  const stagingDefault = (import.meta as any).env?.VITE_STAGING_DEFAULT_THEME as Theme | undefined;

  if (isStaging) {
    try {
      const queryTheme = new URLSearchParams(window.location.search).get("theme");
      if (queryTheme === "light" || queryTheme === "dark") {
        return queryTheme;
      }
    } catch {
      // Ignore query parse failures
    }
  }

  try {
    const savedTheme = localStorage.getItem("theme") as Theme | null;
    if (savedTheme === "light" || savedTheme === "dark") {
      return savedTheme;
    }
  } catch {
    // Ignore storage read failures
  }

  if (stagingDefault === "light" || stagingDefault === "dark") {
    return stagingDefault;
  }

  try {
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    return prefersDark ? "dark" : "light";
  } catch {
    return "dark";
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>(resolveInitialTheme);

  useEffect(() => {
    const resolved = resolveInitialTheme();
    setTheme((prev) => (prev === resolved ? prev : resolved));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(theme);
    try {
      localStorage.setItem("theme", theme);
    } catch {
      // Ignore storage write failures
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return context;
}
