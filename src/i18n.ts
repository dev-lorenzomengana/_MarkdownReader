// Lingua dell'interfaccia: italiano se il sistema è in italiano, altrimenti inglese.
// ponytail: due lingue, testi accanto al codice; un file per lingua quando se ne aggiunge una terza.
export const italian = navigator.language.toLowerCase().startsWith("it");
export const tr = (en: string, it: string) => (italian ? it : en);
document.documentElement.lang = italian ? "it" : "en";
