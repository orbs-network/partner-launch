import { createContext } from "react";

// The setup stays mounted behind other pages to preserve in-progress forms.
export const SetupVisibilityContext = createContext(true);
