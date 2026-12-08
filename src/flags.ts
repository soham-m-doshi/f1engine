// Flags for the results screen. FastF1 has no nationalities, so this lists every exported driver's
// country by driver code (2021 to 2026; src/flags.test.ts fails when a driver in the data is missing). Flag images come from the flag-icons package
// (MIT licence); only the flags imported here end up in the built site.
import ar from "flag-icons/flags/4x3/ar.svg";
import au from "flag-icons/flags/4x3/au.svg";
import br from "flag-icons/flags/4x3/br.svg";
import ca from "flag-icons/flags/4x3/ca.svg";
import cn from "flag-icons/flags/4x3/cn.svg";
import dk from "flag-icons/flags/4x3/dk.svg";
import de from "flag-icons/flags/4x3/de.svg";
import es from "flag-icons/flags/4x3/es.svg";
import fi from "flag-icons/flags/4x3/fi.svg";
import fr from "flag-icons/flags/4x3/fr.svg";
import gb from "flag-icons/flags/4x3/gb.svg";
import it from "flag-icons/flags/4x3/it.svg";
import jp from "flag-icons/flags/4x3/jp.svg";
import mc from "flag-icons/flags/4x3/mc.svg";
import mx from "flag-icons/flags/4x3/mx.svg";
import nl from "flag-icons/flags/4x3/nl.svg";
import nz from "flag-icons/flags/4x3/nz.svg";
import pl from "flag-icons/flags/4x3/pl.svg";
import ru from "flag-icons/flags/4x3/ru.svg";
import th from "flag-icons/flags/4x3/th.svg";
import us from "flag-icons/flags/4x3/us.svg";

const FLAGS: Record<string, { url: string; country: string }> = {
  ar: { url: ar, country: "Argentina" },
  au: { url: au, country: "Australia" },
  br: { url: br, country: "Brazil" },
  ca: { url: ca, country: "Canada" },
  cn: { url: cn, country: "China" },
  dk: { url: dk, country: "Denmark" },
  de: { url: de, country: "Germany" },
  es: { url: es, country: "Spain" },
  fi: { url: fi, country: "Finland" },
  fr: { url: fr, country: "France" },
  gb: { url: gb, country: "United Kingdom" },
  it: { url: it, country: "Italy" },
  jp: { url: jp, country: "Japan" },
  mc: { url: mc, country: "Monaco" },
  mx: { url: mx, country: "Mexico" },
  nl: { url: nl, country: "Netherlands" },
  nz: { url: nz, country: "New Zealand" },
  pl: { url: pl, country: "Poland" },
  ru: { url: ru, country: "Russia" },
  th: { url: th, country: "Thailand" },
  us: { url: us, country: "United States" },
};

const DRIVER_COUNTRY: Record<string, string> = {
  VER: "nl", HAD: "fr", ANT: "it", RUS: "gb", HAM: "gb", LEC: "mc", NOR: "gb", PIA: "au",
  ALO: "es", STR: "ca", GAS: "fr", COL: "ar", ALB: "th", SAI: "es", LAW: "nz", LIN: "gb",
  HUL: "de", BOR: "br", OCO: "fr", BEA: "gb", PER: "mx", BOT: "fi",
  // Drivers from earlier seasons, and 2026's reserves and rookies.
  RIC: "au", TSU: "jp", RAI: "fi", GIO: "it", VET: "de", MSC: "de", LAT: "ca", MAZ: "ru", KUB: "pl",
  MAG: "dk", ZHO: "cn", DEV: "nl", SAR: "us", DOO: "au", HIR: "jp", CAM: "br",
};

/** The country code we know for a driver code, or undefined. */
export function driverCountry(code: string): string | undefined {
  return FLAGS[DRIVER_COUNTRY[code]] ? DRIVER_COUNTRY[code] : undefined;
}

/** A small flag image for a driver, or an empty span if we don't know their country. */
export function driverFlag(code: string): HTMLElement {
  const flag = FLAGS[DRIVER_COUNTRY[code]];
  if (!flag) return document.createElement("span");
  const image = new Image();
  image.className = "driver-flag";
  image.src = flag.url;
  image.alt = flag.country;
  image.title = flag.country;
  return image;
}
