export function convertUTCtoEastern(
    utcString: string,
    format: "MM/dd hh:mm a" | "MM/dd HH:mm" | "hh:mm a" | "yyyy-MM-dd HH:mm:ss.SSSXXX" = "MM/dd HH:mm",
    isLocalTime: boolean = false
): string {
    // Normalize input to ISO 8601 format if needed
    let normalizedUtcString = utcString.includes('T') ? utcString : utcString.replace(' ', 'T');
    // Truncate fractional seconds to milliseconds (3 digits) if present
    normalizedUtcString = normalizedUtcString.replace(/\.(\d{3})\d*/, '.$1');
    normalizedUtcString = normalizedUtcString.replace(/(T[\d:.]+)([+-]\d{2})$/, '$1$2:00');
    const hasTimezone = /(Z|[+-]\d{2}:?\d{2})$/.test(normalizedUtcString);
    if (!hasTimezone) {
        normalizedUtcString += 'Z';
    }

    // If the input is in local time, adjust it to UTC
    let utcDate: Date;
    if (isLocalTime) {
        const [datePart, timePart] = normalizedUtcString.split('T');
        const [year, month, day] = datePart.split('-').map(Number);
        const [hour, minute, secondPart] = timePart.replace('Z', '').split(':');
        const [second, millisecond = '0'] = secondPart.split('.').map(Number);

        // Create a Date object in local time and convert to UTC
        const localDate = new Date(year, month - 1, day, Number(hour), Number(minute), Number(second), Number(millisecond));
        utcDate = new Date(localDate.getTime() - localDate.getTimezoneOffset() * 60000); // Adjust to UTC
    } else {
        utcDate = new Date(normalizedUtcString);
    }

    const options: Intl.DateTimeFormatOptions = {
        timeZone: 'America/New_York', // Use proper Eastern Time zone
        year: format.includes("yyyy") ? "numeric" : undefined,
        month: format.includes("MM") ? "2-digit" : undefined,
        day: format.includes("dd") ? "2-digit" : undefined,
        hour: "2-digit",
        minute: "2-digit",
        second: format.includes("ss") ? "2-digit" : undefined,
        fractionalSecondDigits: format.includes("SSS") ? 3 : undefined,
        hour12: format.includes("a"), // Enable 12-hour format if "a" is in the format
    };

    // Guard against malformed/empty inputs so a single bad timestamp can never
    // crash the whole page via Intl.format throwing "Invalid time value".
    if (isNaN(utcDate.getTime())) {
        return '—';
    }

    const formatter = new Intl.DateTimeFormat('en-US', options);
    return formatter.format(utcDate);
}

export function asUtcIfZoneless(value: string): string {
    const s = value.trim();
    if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(s)) return value;
    if (/(Z|[+-]\d{2}(:?\d{2})?)$/.test(s)) return value;
    return `${s.replace(' ', 'T')}Z`;
}

export function isMarketOpen(date = new Date()) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';

    const weekday = get('weekday');
    if (weekday === 'Sat' || weekday === 'Sun') return false;

    const minutesET = Number(get('hour')) * 60 + Number(get('minute'));
    return minutesET >= 9 * 60 + 30 && minutesET <= 16 * 60;
}

export function getEasternDateString(date: Date = new Date()): string {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}`;
}
