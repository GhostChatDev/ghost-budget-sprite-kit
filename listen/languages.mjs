// The 99 languages the listener was taught, in its own order; the small model knows the ones with much speech in the world best.
export const LANGUAGE_CODES = "en zh de es ru ko fr ja pt tr pl ca nl ar sv it id hi fi vi he uk el ms cs ro da hu ta no th ur hr bg lt la mi ml cy sk te fa lv bn sr az sl kn et mk br eu is hy ne mn bs kk sq sw gl mr pa si km sn yo so af oc ka be tg sd gu am yi lo uz fo ht ps tk nn mt sa lb my bo tl mg as tt haw ln ha ba jw su".split(" ");
export const WELL = ["en", "es", "fr", "de", "it", "pt", "nl", "ru", "pl", "tr", "id", "tl", "ja", "ko", "zh", "hi", "ar", "vi"];
export const nameOf = (code) => { try { return new Intl.DisplayNames(["en"], { type: "language" }).of(code === "jw" ? "jv" : code) ?? code; } catch { return code; } };
