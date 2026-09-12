export const DEFAULT_AMMOSYNC_BUSINESS_TIME_ZONE = "America/Phoenix";

function timeZonePart(date: Date, timeZone: string, timeZoneName: "short" | "longOffset"): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName })
    .formatToParts(date)
    .find((part) => part.type === "timeZoneName")?.value ?? timeZone;
}

export function formatTervoryEventTime(
  epochSeconds: number,
  timeZone = DEFAULT_AMMOSYNC_BUSINESS_TIME_ZONE,
): string {
  const date = new Date(epochSeconds * 1_000);
  const dateTimeFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(
    dateTimeFormatter
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  const abbreviation = timeZonePart(date, timeZone, "short");
  const offset = timeZonePart(date, timeZone, "longOffset").replace(/^GMT/, "UTC");
  return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute}:${parts.second} ${abbreviation} (${offset})`;
}
