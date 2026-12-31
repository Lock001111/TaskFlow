package com.taskflowpro.app.widget;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class QuickTaskParser {
    public static final int MAX_TAGS = 20;

    public static class ParsedResult {
        public String title = "";
        public String category; // nullable when not matched
        public String subcategory = "";
        public String priority; // nullable when not specified
        public String recurrence; // nullable when not specified ("daily","weekly","monthly","yearly","custom")
        public int customIntervalValue = 1;
        public String customIntervalUnit = "days"; // "days"|"weeks"|"months"|"years"
        public boolean hasDeadline = false;
        public String dueDate;
        public String dueTime;
        public boolean hasReminder = false;
        public String reminderDate;
        public String reminderTime;
        public String explicitSchedule = "unspecified"; // "deadline" | "reminder" | "none" | "unspecified"
        public final List<String> tags = new ArrayList<>();
    }

    private static final Map<String, Integer> WEEKDAY_MAP = new LinkedHashMap<>();
    private static final Map<String, Integer> MONTH_NAME_MAP = new LinkedHashMap<>();
    private static final String MONTH_NAME_PATTERN =
        "januari|january|jan|februari|february|feb|maret|march|mar|april|apr|mei|may|"
        + "juni|june|jun|juli|july|jul|agustus|august|agu|agt|aug|september|sept|sep|"
        + "oktober|october|okt|oct|november|nov|nop|desember|december|des|dec";
    private static final String WEEKDAY_PATTERN =
        "senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu|ahad|monday|tuesday|wednesday|thursday|friday|saturday|sunday";

    static {
        WEEKDAY_MAP.put("minggu", Calendar.SUNDAY);
        WEEKDAY_MAP.put("ahad", Calendar.SUNDAY);
        WEEKDAY_MAP.put("sunday", Calendar.SUNDAY);
        WEEKDAY_MAP.put("senin", Calendar.MONDAY);
        WEEKDAY_MAP.put("monday", Calendar.MONDAY);
        WEEKDAY_MAP.put("selasa", Calendar.TUESDAY);
        WEEKDAY_MAP.put("tuesday", Calendar.TUESDAY);
        WEEKDAY_MAP.put("rabu", Calendar.WEDNESDAY);
        WEEKDAY_MAP.put("wednesday", Calendar.WEDNESDAY);
        WEEKDAY_MAP.put("kamis", Calendar.THURSDAY);
        WEEKDAY_MAP.put("thursday", Calendar.THURSDAY);
        WEEKDAY_MAP.put("jumat", Calendar.FRIDAY);
        WEEKDAY_MAP.put("jum'at", Calendar.FRIDAY);
        WEEKDAY_MAP.put("friday", Calendar.FRIDAY);
        WEEKDAY_MAP.put("sabtu", Calendar.SATURDAY);
        WEEKDAY_MAP.put("saturday", Calendar.SATURDAY);

        MONTH_NAME_MAP.put("jan", 1);
        MONTH_NAME_MAP.put("januari", 1);
        MONTH_NAME_MAP.put("january", 1);
        MONTH_NAME_MAP.put("feb", 2);
        MONTH_NAME_MAP.put("februari", 2);
        MONTH_NAME_MAP.put("february", 2);
        MONTH_NAME_MAP.put("mar", 3);
        MONTH_NAME_MAP.put("maret", 3);
        MONTH_NAME_MAP.put("march", 3);
        MONTH_NAME_MAP.put("apr", 4);
        MONTH_NAME_MAP.put("april", 4);
        MONTH_NAME_MAP.put("mei", 5);
        MONTH_NAME_MAP.put("may", 5);
        MONTH_NAME_MAP.put("jun", 6);
        MONTH_NAME_MAP.put("juni", 6);
        MONTH_NAME_MAP.put("june", 6);
        MONTH_NAME_MAP.put("jul", 7);
        MONTH_NAME_MAP.put("juli", 7);
        MONTH_NAME_MAP.put("july", 7);
        MONTH_NAME_MAP.put("agu", 8);
        MONTH_NAME_MAP.put("agt", 8);
        MONTH_NAME_MAP.put("agustus", 8);
        MONTH_NAME_MAP.put("aug", 8);
        MONTH_NAME_MAP.put("august", 8);
        MONTH_NAME_MAP.put("sep", 9);
        MONTH_NAME_MAP.put("sept", 9);
        MONTH_NAME_MAP.put("september", 9);
        MONTH_NAME_MAP.put("okt", 10);
        MONTH_NAME_MAP.put("oktober", 10);
        MONTH_NAME_MAP.put("oct", 10);
        MONTH_NAME_MAP.put("october", 10);
        MONTH_NAME_MAP.put("nov", 11);
        MONTH_NAME_MAP.put("nop", 11);
        MONTH_NAME_MAP.put("november", 11);
        MONTH_NAME_MAP.put("des", 12);
        MONTH_NAME_MAP.put("desember", 12);
        MONTH_NAME_MAP.put("dec", 12);
        MONTH_NAME_MAP.put("december", 12);
    }

    private QuickTaskParser() {}

    private static String toDateStr(Calendar cal) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(cal.getTime());
    }

    private static String formatValidYmd(int yearNum, int monthNum, int dayNum) {
        int y = (yearNum >= 0 && yearNum < 100) ? (yearNum + 2000) : yearNum;
        if (y < 1970 || y > 2100 || monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31) {
            return null;
        }
        Calendar cal = Calendar.getInstance();
        cal.setLenient(false);
        cal.set(Calendar.YEAR, y);
        cal.set(Calendar.MONTH, monthNum - 1);
        cal.set(Calendar.DAY_OF_MONTH, dayNum);
        try {
            cal.getTime();
            return String.format(Locale.US, "%04d-%02d-%02d", y, monthNum, dayNum);
        } catch (Exception ignored) {
            return null;
        }
    }

    private static String resolveUpcomingDayMonthDate(int monthNum, int dayNum, Calendar base) {
        String todayStr = toDateStr(base);
        int startYear = base.get(Calendar.YEAR);
        for (int offset = 0; offset <= 8; offset++) {
            String candidate = formatValidYmd(startYear + offset, monthNum, dayNum);
            if (candidate != null && candidate.compareTo(todayStr) >= 0) {
                return candidate;
            }
        }
        return null;
    }

    private static String resolveNextYearSameMonthDay(int monthNum, int dayNum, int startYear) {
        for (int offset = 1; offset <= 8; offset++) {
            String candidate = formatValidYmd(startYear + offset, monthNum, dayNum);
            if (candidate != null) {
                return candidate;
            }
        }
        return null;
    }

    private static boolean isDateTimePastOrNow(String dateStr, String timeStr, Calendar now) {
        if (dateStr == null || timeStr == null) return false;
        try {
            SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US);
            fmt.setLenient(false);
            Date parsed = fmt.parse(dateStr.trim() + " " + timeStr.trim());
            return parsed != null && parsed.getTime() <= now.getTimeInMillis();
        } catch (Exception ignored) {
            return false;
        }
    }

    private static Calendar addDaysCal(Calendar base, int days) {
        Calendar cal = (Calendar) base.clone();
        cal.add(Calendar.DAY_OF_MONTH, days);
        return cal;
    }

    private static Calendar addMonthsClampedCal(Calendar base, int monthsToAdd) {
        int origDay = base.get(Calendar.DAY_OF_MONTH);
        Calendar target = (Calendar) base.clone();
        target.set(Calendar.DAY_OF_MONTH, 1);
        target.add(Calendar.MONTH, monthsToAdd);
        int maxDay = target.getActualMaximum(Calendar.DAY_OF_MONTH);
        target.set(Calendar.DAY_OF_MONTH, Math.min(origDay, maxDay));
        return target;
    }

    private static Calendar nextWeekday(int targetCalendarDay, Calendar base) {
        int current = base.get(Calendar.DAY_OF_WEEK);
        int diff = (targetCalendarDay - current + 7) % 7;
        if (diff == 0) diff = 7;
        return addDaysCal(base, diff);
    }

    private static Calendar sameOrNextWeekday(int targetCalendarDay, Calendar base) {
        int current = base.get(Calendar.DAY_OF_WEEK);
        int diff = (targetCalendarDay - current + 7) % 7;
        return addDaysCal(base, diff);
    }

    private static Calendar weekdayInNextWeek(int targetCalendarDay, Calendar base) {
        int isoCurrentOffset = (base.get(Calendar.DAY_OF_WEEK) - Calendar.MONDAY + 7) % 7;
        Calendar thisMonday = addDaysCal(base, -isoCurrentOffset);
        Calendar nextMonday = addDaysCal(thisMonday, 7);
        int isoTargetOffset = (targetCalendarDay - Calendar.MONDAY + 7) % 7;
        return addDaysCal(nextMonday, isoTargetOffset);
    }

    private static Calendar endOfCurrentWeekSaturday(Calendar base) {
        int diff = (Calendar.SATURDAY - base.get(Calendar.DAY_OF_WEEK) + 7) % 7;
        return addDaysCal(base, diff);
    }

    private static Calendar startOfNextWeekMonday(Calendar base) {
        int diff = (Calendar.MONDAY - base.get(Calendar.DAY_OF_WEEK) + 7) % 7;
        if (diff == 0) diff = 7;
        return addDaysCal(base, diff);
    }

    private static Calendar endOfMonthCal(Calendar base) {
        Calendar target = (Calendar) base.clone();
        target.set(Calendar.DAY_OF_MONTH, target.getActualMaximum(Calendar.DAY_OF_MONTH));
        return target;
    }

    private static Calendar startOfNextMonthCal(Calendar base) {
        Calendar target = (Calendar) base.clone();
        target.set(Calendar.DAY_OF_MONTH, 1);
        target.add(Calendar.MONTH, 1);
        return target;
    }

    private static Calendar endOfYearCal(Calendar base) {
        Calendar target = (Calendar) base.clone();
        target.set(Calendar.MONTH, Calendar.DECEMBER);
        target.set(Calendar.DAY_OF_MONTH, 31);
        return target;
    }

    private static Calendar startOfNextYearCal(Calendar base) {
        Calendar target = (Calendar) base.clone();
        target.add(Calendar.YEAR, 1);
        target.set(Calendar.MONTH, Calendar.JANUARY);
        target.set(Calendar.DAY_OF_MONTH, 1);
        return target;
    }

    private static Calendar nextDayOfMonthCal(int dayNum, Calendar base) {
        int curDay = base.get(Calendar.DAY_OF_MONTH);
        int offset = dayNum >= curDay ? 0 : 1;
        Calendar target = (Calendar) base.clone();
        target.set(Calendar.DAY_OF_MONTH, 1);
        target.add(Calendar.MONTH, offset);
        int maxDay = target.getActualMaximum(Calendar.DAY_OF_MONTH);
        target.set(Calendar.DAY_OF_MONTH, Math.min(dayNum, maxDay));
        return target;
    }

    private static void maskSpan(StringBuilder sb, int start, int end) {
        for (int i = start; i < end && i < sb.length(); i++) {
            sb.setCharAt(i, ' ');
        }
    }

    private static int countLeadingSpaces(String s) {
        int i = 0;
        while (i < s.length() && Character.isWhitespace(s.charAt(i))) {
            i++;
        }
        return i;
    }

    private static class MatchedDateCandidate {
        final int pos;
        final String dateStr;
        final boolean hasImplicitYear;
        final int implicitMonth;
        final int implicitDay;

        MatchedDateCandidate(int pos, String dateStr) {
            this(pos, dateStr, false, 0, 0);
        }

        MatchedDateCandidate(
            int pos,
            String dateStr,
            boolean hasImplicitYear,
            int implicitMonth,
            int implicitDay
        ) {
            this.pos = pos;
            this.dateStr = dateStr;
            this.hasImplicitYear = hasImplicitYear;
            this.implicitMonth = implicitMonth;
            this.implicitDay = implicitDay;
        }
    }

    private static class MatchedTimeCandidate {
        final int pos;
        final String timeStr;

        MatchedTimeCandidate(int pos, String timeStr) {
            this.pos = pos;
            this.timeStr = timeStr;
        }
    }

    private static final String TOD_PATTERN = "pagi|siang|sore|petang|malam";

    private static int resolveHourWithPeriod(int rawHour, String period) {
        if (period == null || period.trim().isEmpty()) {
            return ((rawHour % 24) + 24) % 24;
        }
        String p = period.toLowerCase(Locale.ROOT);
        if ("pagi".equals(p)) {
            return rawHour == 12 ? 0 : rawHour;
        }
        if ("siang".equals(p)) {
            return (rawHour >= 1 && rawHour <= 5) ? (rawHour + 12) : rawHour;
        }
        if ("sore".equals(p) || "petang".equals(p)) {
            return (rawHour >= 1 && rawHour <= 8) ? (rawHour + 12) : rawHour;
        }
        if ("malam".equals(p)) {
            if (rawHour == 12) return 0;
            return (rawHour >= 6 && rawHour <= 11) ? (rawHour + 12) : rawHour;
        }
        return ((rawHour % 24) + 24) % 24;
    }

    private static String formatTimeWithModifier(int rawHour, String period, String modifier, int offsetMinutes) {
        int baseH = resolveHourWithPeriod(rawHour, period);
        int totalMins = baseH * 60;
        if (modifier != null && "kurang".equalsIgnoreCase(modifier)) {
            totalMins -= offsetMinutes;
        } else {
            totalMins += offsetMinutes;
        }
        totalMins = ((totalMins % 1440) + 1440) % 1440;
        int hh = totalMins / 60;
        int mm = totalMins % 60;
        return String.format(Locale.US, "%02d:%02d", hh, mm);
    }

    private static Pattern buildPhrasePattern(String phrase) {
        return Pattern.compile(
            "(^|[\\s,.;:!?(\\[\\\"'])(" + Pattern.quote(phrase) + ")(?=$|[\\s,.;:!?\\)\\\"'])",
            Pattern.CASE_INSENSITIVE
        );
    }

    private static String stripFirstMatchWithPrefix(String working, Matcher m) {
        String prefix = m.group(1) != null ? m.group(1) : " ";
        return working.substring(0, m.start()) + prefix + working.substring(m.end());
    }

    public static String normalizeTag(String raw) {
        if (raw == null) return "";
        String clean = raw.replaceAll("^#+", "")
            .trim()
            .replaceAll("\\s+", "-")
            .replaceAll("[^a-zA-Z0-9_\\-\\u00C0-\\u024F]", "")
            .toLowerCase(Locale.ROOT);
        if (clean.length() > 32) clean = clean.substring(0, 32);
        return clean;
    }

    private static boolean isLowercaseAbbrev(String stripped) {
        String lower = stripped.toLowerCase(Locale.ROOT);
        if ("a.n.".equals(lower) || "a.n".equals(lower) ||
            "s.d.".equals(lower) || "s.d".equals(lower) ||
            "d.a.".equals(lower) || "d.a".equals(lower) ||
            "u.p.".equals(lower) || "u.p".equals(lower) ||
            "u.b.".equals(lower) || "u.b".equals(lower) ||
            "dll.".equals(lower) || "dkk.".equals(lower) ||
            "dsb.".equals(lower) || "tsb.".equals(lower)) {
            return true;
        }
        return stripped.matches("(?i)^(?:[a-z]\\.){2,}$");
    }

    private static String formatSmartSegment(String segment) {
        if (segment == null || segment.isEmpty()) return segment == null ? "" : segment;
        String lower = segment.toLowerCase(Locale.ROOT);
        if (lower.startsWith("http://") || lower.startsWith("https://") || lower.startsWith("www.") || segment.contains("@")) {
            return segment;
        }
        String stripped = segment.replaceAll("^[^\\p{L}0-9]+|[^\\p{L}0-9.]+$", "");
        if (isLowercaseAbbrev(stripped)) {
            return segment;
        }
        int firstLetterIdx = -1;
        boolean hasUppercaseAfterFirst = false;
        for (int i = 0; i < segment.length(); i++) {
            char ch = segment.charAt(i);
            if (!Character.isLetter(ch)) continue;
            if (firstLetterIdx == -1) {
                firstLetterIdx = i;
            } else if (Character.isUpperCase(ch)) {
                hasUppercaseAfterFirst = true;
                break;
            }
        }
        if (firstLetterIdx == -1 || hasUppercaseAfterFirst) {
            return segment;
        }
        char upper = Character.toUpperCase(segment.charAt(firstLetterIdx));
        return segment.substring(0, firstLetterIdx) + upper + segment.substring(firstLetterIdx + 1);
    }

    public static String smartTitleCase(String text) {
        if (text == null) return "";
        String trimmed = text.trim().replaceAll("\\s+", " ");
        if (trimmed.isEmpty()) return "";
        String[] tokens = trimmed.split(" ");
        StringBuilder out = new StringBuilder();
        for (int t = 0; t < tokens.length; t++) {
            if (t > 0) out.append(' ');
            String token = tokens[t];
            if (token.startsWith("#") || token.startsWith("!") ||
                token.toLowerCase(Locale.ROOT).startsWith("http://") ||
                token.toLowerCase(Locale.ROOT).startsWith("https://") ||
                token.toLowerCase(Locale.ROOT).startsWith("www.") ||
                token.contains("@")) {
                out.append(token);
                continue;
            }
            StringBuilder segBuf = new StringBuilder();
            StringBuilder part = new StringBuilder();
            for (int i = 0; i < token.length(); i++) {
                char c = token.charAt(i);
                if (c == '/' || c == '-') {
                    segBuf.append(formatSmartSegment(part.toString()));
                    part.setLength(0);
                    segBuf.append(c);
                } else {
                    part.append(c);
                }
            }
            segBuf.append(formatSmartSegment(part.toString()));
            out.append(segBuf);
        }
        return out.toString();
    }

    private static class CatSubPair {
        final String category;
        final String subcategory;

        CatSubPair(String category, String subcategory) {
            this.category = category;
            this.subcategory = subcategory;
        }
    }

    public static ParsedResult parse(String rawInput, WidgetSnapshotData snapshot) {
        ParsedResult out = new ParsedResult();
        if (rawInput == null || rawInput.trim().isEmpty()) {
            return out;
        }

        String working = " " + rawInput + " ";

        // 1. Priority parsing: !kritis, !tinggi, !sedang, !rendah
        Pattern prioPattern = Pattern.compile(
            "(?:^|\\s)!(kritis|critical|mendesak|urgent|tinggi|high|sedang|normal|medium|rendah|low)(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        );
        Matcher prioMatcher = prioPattern.matcher(working);
        if (prioMatcher.find()) {
            String tok = prioMatcher.group(1).toLowerCase(Locale.ROOT);
            if ("kritis".equals(tok) || "critical".equals(tok) || "mendesak".equals(tok) || "urgent".equals(tok)) {
                out.priority = "critical";
            } else if ("tinggi".equals(tok) || "high".equals(tok)) {
                out.priority = "high";
            } else if ("rendah".equals(tok) || "low".equals(tok)) {
                out.priority = "low";
            } else {
                out.priority = "medium";
            }
            working = working.substring(0, prioMatcher.start()) + " " + working.substring(prioMatcher.end());
        }

        List<String> cats = snapshot != null && snapshot.categories != null
            ? new ArrayList<>(snapshot.categories)
            : new ArrayList<String>();

        // 2. Hash tokens (#Category, #Category/Subcategory, or #tag)
        Pattern hashPattern = Pattern.compile("(?:^|\\s)#([^\\s#]+)(?=\\s|$)");
        Matcher hashMatcher = hashPattern.matcher(working);
        StringBuffer sb = new StringBuffer();
        while (hashMatcher.find()) {
            String body = hashMatcher.group(1);
            int slashIdx = body.indexOf('/');
            String part1 = slashIdx >= 0 ? body.substring(0, slashIdx) : body;
            String part2 = slashIdx >= 0 ? body.substring(slashIdx + 1) : "";

            String foundCat = null;
            for (String c : cats) {
                if (c != null && c.equalsIgnoreCase(part1)) {
                    foundCat = c;
                    break;
                }
            }
            if (foundCat != null && out.category == null) {
                out.category = foundCat;
                if (!part2.isEmpty()) {
                    List<String> subs = snapshot.getSubcategories(foundCat);
                    String matchedSub = null;
                    for (String s : subs) {
                        if (s != null && s.equalsIgnoreCase(part2)) {
                            matchedSub = s;
                            break;
                        }
                    }
                    out.subcategory = matchedSub != null ? matchedSub : part2;
                }
            } else {
                String cleanTag = normalizeTag(body);
                if (!cleanTag.isEmpty() && !out.tags.contains(cleanTag) && out.tags.size() < MAX_TAGS) {
                    out.tags.add(cleanTag);
                }
            }
            hashMatcher.appendReplacement(sb, " ");
        }
        hashMatcher.appendTail(sb);
        working = sb.toString();

        // 2B. Bare category & subcategory matching without '#' (strips matched words cleanly)
        if (out.category == null && !cats.isEmpty() && snapshot != null) {
            for (String c : cats) {
                if (c == null || c.trim().isEmpty()) continue;
                List<String> subs = snapshot.getSubcategories(c);
                for (String s : subs) {
                    if (s == null || s.trim().isEmpty()) continue;
                    Matcher slashMatcher = buildPhrasePattern(c + "/" + s).matcher(working);
                    if (slashMatcher.find()) {
                        out.category = c;
                        out.subcategory = s;
                        working = stripFirstMatchWithPrefix(working, slashMatcher);
                        break;
                    }
                }
                if (out.category != null) break;
            }
        }

        if (out.category == null && !cats.isEmpty()) {
            List<String> sortedCats = new ArrayList<>(cats);
            Collections.sort(sortedCats, new Comparator<String>() {
                @Override
                public int compare(String a, String b) {
                    return Integer.compare(b != null ? b.length() : 0, a != null ? a.length() : 0);
                }
            });

            for (String c : sortedCats) {
                if (c == null || c.trim().isEmpty()) continue;
                Matcher catMatcher = buildPhrasePattern(c).matcher(working);
                if (catMatcher.find()) {
                    out.category = c;
                    working = stripFirstMatchWithPrefix(working, catMatcher);
                    break;
                }
            }

            if (out.category != null && snapshot != null) {
                List<String> ownSubs = new ArrayList<>(snapshot.getSubcategories(out.category));
                Collections.sort(ownSubs, new Comparator<String>() {
                    @Override
                    public int compare(String a, String b) {
                        return Integer.compare(b != null ? b.length() : 0, a != null ? a.length() : 0);
                    }
                });
                for (String s : ownSubs) {
                    if (s == null || s.trim().isEmpty()) continue;
                    Matcher subMatcher = buildPhrasePattern(s).matcher(working);
                    if (subMatcher.find()) {
                        out.subcategory = s;
                        working = stripFirstMatchWithPrefix(working, subMatcher);
                        break;
                    }
                }
            } else if (snapshot != null) {
                List<CatSubPair> pairs = new ArrayList<>();
                for (String c : cats) {
                    if (c == null || c.trim().isEmpty()) continue;
                    for (String s : snapshot.getSubcategories(c)) {
                        if (s != null && !s.trim().isEmpty()) {
                            pairs.add(new CatSubPair(c, s));
                        }
                    }
                }
                Collections.sort(pairs, new Comparator<CatSubPair>() {
                    @Override
                    public int compare(CatSubPair a, CatSubPair b) {
                        return Integer.compare(b.subcategory.length(), a.subcategory.length());
                    }
                });
                for (CatSubPair pair : pairs) {
                    Matcher subMatcher = buildPhrasePattern(pair.subcategory).matcher(working);
                    if (subMatcher.find()) {
                        out.category = pair.category;
                        out.subcategory = pair.subcategory;
                        working = stripFirstMatchWithPrefix(working, subMatcher);
                        break;
                    }
                }
            }
        } else if (out.category != null && (out.subcategory == null || out.subcategory.isEmpty()) && snapshot != null) {
            List<String> ownSubs = new ArrayList<>(snapshot.getSubcategories(out.category));
            Collections.sort(ownSubs, new Comparator<String>() {
                @Override
                public int compare(String a, String b) {
                    return Integer.compare(b != null ? b.length() : 0, a != null ? a.length() : 0);
                }
            });
            for (String s : ownSubs) {
                if (s == null || s.trim().isEmpty()) continue;
                Matcher subMatcher = buildPhrasePattern(s).matcher(working);
                if (subMatcher.find()) {
                    out.subcategory = s;
                    working = stripFirstMatchWithPrefix(working, subMatcher);
                    break;
                }
            }
        }

        Calendar todayCal = Calendar.getInstance();
        String todayStr = toDateStr(todayCal);
        String recurrenceAnchorDate = null;

        // 3. Recurrence parsing (most specific first)
        // 3A. Custom interval: "setiap 5 hari", "tiap 2 minggu", "setiap 5 bulan", "tiap 2 tahun"
        Matcher customRecM = Pattern.compile(
            "(?:^|\\s)(?:setiap|tiap)\\s+(\\d{1,3})\\s*(hari|minggu|pekan|bulan|tahun)(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(working);
        if (customRecM.find()) {
            int nVal = 1;
            try {
                nVal = Math.max(1, Math.min(3650, Integer.parseInt(customRecM.group(1))));
            } catch (Exception ignored) {}
            String rawUnit = customRecM.group(2).toLowerCase(Locale.ROOT);
            String mappedUnit = ("minggu".equals(rawUnit) || "pekan".equals(rawUnit)) ? "weeks"
                : ("bulan".equals(rawUnit) ? "months"
                : ("tahun".equals(rawUnit) ? "years" : "days"));
            if (nVal == 1) {
                out.recurrence = "weeks".equals(mappedUnit) ? "weekly"
                    : ("months".equals(mappedUnit) ? "monthly"
                    : ("years".equals(mappedUnit) ? "yearly" : "daily"));
            } else {
                out.recurrence = "custom";
                out.customIntervalValue = nVal;
                out.customIntervalUnit = mappedUnit;
            }
            recurrenceAnchorDate = todayStr;
            working = working.substring(0, customRecM.start()) + " " + working.substring(customRecM.end());
        }

        // 3B. Weekday cycle: "setiap hari senin", "setiap hari minggu", "tiap jumat"
        if (out.recurrence == null) {
            Matcher wdRecM = Pattern.compile(
                "(?:^|\\s)(?:setiap|tiap)\\s+(?:hari\\s+)?(" + WEEKDAY_PATTERN + ")(?=\\s|$)",
                Pattern.CASE_INSENSITIVE
            ).matcher(working);
            if (wdRecM.find()) {
                String wdToken = wdRecM.group(1).toLowerCase(Locale.ROOT);
                boolean hasExplicitHari = Pattern.compile(
                    "(?:setiap|tiap)\\s+hari\\s+",
                    Pattern.CASE_INSENSITIVE
                ).matcher(wdRecM.group(0)).find();
                Integer wdIdx = WEEKDAY_MAP.get(wdToken);
                if (wdIdx != null && (!"minggu".equals(wdToken) || hasExplicitHari)) {
                    out.recurrence = "weekly";
                    recurrenceAnchorDate = toDateStr(sameOrNextWeekday(wdIdx, todayCal));
                    working = working.substring(0, wdRecM.start()) + " " + working.substring(wdRecM.end());
                }
            }
        }

        // 3C. Monthly day-of-month cycle: "setiap tanggal 15", "tiap tgl 1"
        if (out.recurrence == null) {
            Matcher domRecM = Pattern.compile(
                "(?:^|\\s)(?:setiap|tiap)\\s+(?:tanggal|tgl)\\s+(\\d{1,2})(?=\\s|$)",
                Pattern.CASE_INSENSITIVE
            ).matcher(working);
            if (domRecM.find()) {
                try {
                    int dayNum = Integer.parseInt(domRecM.group(1));
                    if (dayNum >= 1 && dayNum <= 31) {
                        out.recurrence = "monthly";
                        recurrenceAnchorDate = toDateStr(nextDayOfMonthCal(dayNum, todayCal));
                        working = working.substring(0, domRecM.start()) + " " + working.substring(domRecM.end());
                    }
                } catch (Exception ignored) {}
            }
        }

        // 3D. Standard single recurrence keywords
        if (out.recurrence == null) {
            String[][] recDefs = {
                { "(?:^|\\s)(?:setiap hari|tiap hari|harian|daily)(?=\\s|$)", "daily" },
                { "(?:^|\\s)(?:setiap minggu|tiap minggu|setiap pekan|tiap pekan|mingguan|weekly)(?=\\s|$)", "weekly" },
                { "(?:^|\\s)(?:setiap bulan|tiap bulan|bulanan|monthly)(?=\\s|$)", "monthly" },
                { "(?:^|\\s)(?:setiap tahun|tiap tahun|tahunan|yearly)(?=\\s|$)", "yearly" },
            };
            for (String[] def : recDefs) {
                Matcher rm = Pattern.compile(def[0], Pattern.CASE_INSENSITIVE).matcher(working);
                if (rm.find()) {
                    out.recurrence = def[1];
                    recurrenceAnchorDate = todayStr;
                    working = working.substring(0, rm.start()) + " " + working.substring(rm.end());
                    break;
                }
            }
        }

        // 4. Explicit schedule keywords
        boolean explicitNoDeadline = false;
        boolean explicitReminder = false;
        boolean explicitDeadlineWord = false;

        Matcher noDlM = Pattern.compile(
            "(?:^|\\s)(tanpa deadline|tanpa batas waktu|tanpa batas|fleksibel)(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(working);
        if (noDlM.find()) {
            explicitNoDeadline = true;
            working = working.substring(0, noDlM.start()) + " " + working.substring(noDlM.end());
        }

        Matcher remM = Pattern.compile(
            "(?:^|\\s)(ingatkan|ingatin|reminder|pengingat|remind|notifikasi|notif)(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(working);
        if (remM.find()) {
            explicitReminder = true;
            working = working.substring(0, remM.start()) + " " + working.substring(remM.end());
        }

        Matcher dlM = Pattern.compile(
            "(?:^|\\s)(deadline|batas waktu|jatuh tempo)(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(working);
        if (dlM.find()) {
            explicitDeadlineWord = true;
            working = working.substring(0, dlM.start()) + " " + working.substring(dlM.end());
        }

        // 5. Date & relative-offset scanning (LAST WINS by character position, ALL matched tokens masked)
        StringBuilder workSb = new StringBuilder(working);
        List<MatchedDateCandidate> dateCandidates = new ArrayList<>();
        List<MatchedTimeCandidate> timeCandidates = new ArrayList<>();

        // 5.1 "<weekday> minggu/pekan depan" -> weekday in NEXT calendar week (Mon-Sun)
        Matcher nextCalWdM = Pattern.compile(
            "(?:^|\\s)(?:hari\\s+)?(" + WEEKDAY_PATTERN + ")\\s+(?:minggu|pekan)\\s+depan(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (nextCalWdM.find()) {
            Integer dayIdx = WEEKDAY_MAP.get(nextCalWdM.group(1).toLowerCase(Locale.ROOT));
            if (dayIdx != null) {
                int tokStart = nextCalWdM.start() + countLeadingSpaces(nextCalWdM.group(0));
                maskSpan(workSb, tokStart, nextCalWdM.end());
                dateCandidates.add(new MatchedDateCandidate(tokStart, toDateStr(weekdayInNextWeek(dayIdx, todayCal))));
            }
        }

        // 5.2 "hari <weekday> (depan|ini|besok)" -> nearest weekday ("hari minggu depan" = +7d on Sunday)
        Matcher hariWdModM = Pattern.compile(
            "(?:^|\\s)hari\\s+(" + WEEKDAY_PATTERN + ")\\s+(depan|ini|besok)(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (hariWdModM.find()) {
            Integer dayIdx = WEEKDAY_MAP.get(hariWdModM.group(1).toLowerCase(Locale.ROOT));
            if (dayIdx != null) {
                int tokStart = hariWdModM.start() + countLeadingSpaces(hariWdModM.group(0));
                maskSpan(workSb, tokStart, hariWdModM.end());
                dateCandidates.add(new MatchedDateCandidate(tokStart, toDateStr(nextWeekday(dayIdx, todayCal))));
            }
        }

        // 5.3 Period shifts: "minggu/pekan depan", "bulan depan", "tahun depan"
        Matcher periodShiftM = Pattern.compile(
            "(?:^|\\s)(minggu depan|pekan depan|next week|bulan depan|next month|tahun depan|next year)(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (periodShiftM.find()) {
            String kw = periodShiftM.group(1).toLowerCase(Locale.ROOT);
            Calendar dt;
            if ("bulan depan".equals(kw) || "next month".equals(kw)) {
                dt = addMonthsClampedCal(todayCal, 1);
            } else if ("tahun depan".equals(kw) || "next year".equals(kw)) {
                dt = addMonthsClampedCal(todayCal, 12);
            } else {
                dt = addDaysCal(todayCal, 7);
            }
            int tokStart = periodShiftM.start() + countLeadingSpaces(periodShiftM.group(0));
            maskSpan(workSb, tokStart, periodShiftM.end());
            dateCandidates.add(new MatchedDateCandidate(tokStart, toDateStr(dt)));
        }

        // 5.4 "besok lusa" -> +2 days
        Matcher besokLusaM = Pattern.compile(
            "(?:^|\\s)(besok\\s+lusa)(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (besokLusaM.find()) {
            int tokStart = besokLusaM.start() + countLeadingSpaces(besokLusaM.group(0));
            maskSpan(workSb, tokStart, besokLusaM.end());
            dateCandidates.add(new MatchedDateCandidate(tokStart, toDateStr(addDaysCal(todayCal, 2))));
        }

        // 5.5 Relative multi-unit future offsets: N minggu/pekan/bulan/tahun lagi, N jam/menit lagi, N hari lagi
        Matcher nPeriodLagiM = Pattern.compile(
            "(?:^|\\s)(\\d{1,3})\\s*(minggu|pekan|bulan|tahun)\\s*(?:lagi|ke\\s*depan|kedepan)(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (nPeriodLagiM.find()) {
            try {
                int n = Integer.parseInt(nPeriodLagiM.group(1));
                if (n > 0) {
                    String unit = nPeriodLagiM.group(2).toLowerCase(Locale.ROOT);
                    Calendar dt = "bulan".equals(unit)
                        ? addMonthsClampedCal(todayCal, n)
                        : ("tahun".equals(unit)
                            ? addMonthsClampedCal(todayCal, n * 12)
                            : addDaysCal(todayCal, n * 7));
                    int tokStart = nPeriodLagiM.start() + countLeadingSpaces(nPeriodLagiM.group(0));
                    maskSpan(workSb, tokStart, nPeriodLagiM.end());
                    dateCandidates.add(new MatchedDateCandidate(tokStart, toDateStr(dt)));
                }
            } catch (Exception ignored) {}
        }

        Matcher nTimeLagiM = Pattern.compile(
            "(?:^|\\s)(\\d{1,3})\\s*(jam|menit|mnt)\\s*(?:lagi|ke\\s*depan|kedepan)(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (nTimeLagiM.find()) {
            try {
                int n = Integer.parseInt(nTimeLagiM.group(1));
                if (n > 0) {
                    String unit = nTimeLagiM.group(2).toLowerCase(Locale.ROOT);
                    Calendar target = (Calendar) todayCal.clone();
                    if ("jam".equals(unit)) target.add(Calendar.HOUR_OF_DAY, n);
                    else target.add(Calendar.MINUTE, n);
                    String timeStr = String.format(
                        Locale.US,
                        "%02d:%02d",
                        target.get(Calendar.HOUR_OF_DAY),
                        target.get(Calendar.MINUTE)
                    );
                    int tokStart = nTimeLagiM.start() + countLeadingSpaces(nTimeLagiM.group(0));
                    maskSpan(workSb, tokStart, nTimeLagiM.end());
                    dateCandidates.add(new MatchedDateCandidate(tokStart, toDateStr(target)));
                    timeCandidates.add(new MatchedTimeCandidate(tokStart, timeStr));
                }
            } catch (Exception ignored) {}
        }

        Matcher nDaysM = Pattern.compile(
            "(?:^|\\s)(\\d{1,3})\\s*hari(?:\\s+(?:lagi|ke\\s*depan|kedepan))?(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (nDaysM.find()) {
            try {
                int n = Integer.parseInt(nDaysM.group(1));
                if (n > 0) {
                    int tokStart = nDaysM.start() + countLeadingSpaces(nDaysM.group(0));
                    maskSpan(workSb, tokStart, nDaysM.end());
                    dateCandidates.add(new MatchedDateCandidate(tokStart, toDateStr(addDaysCal(todayCal, n))));
                }
            } catch (Exception ignored) {}
        }

        // 5.6 Weekday combos: "besok [hari] <weekday>", "<weekday> depan/ini/besok", "hari <weekday>"
        Matcher weekdayComboM = Pattern.compile(
            "(?:^|\\s)(?:(?:besok|tomorrow)\\s+(?:hari\\s+)?(" + WEEKDAY_PATTERN + ")|(" + WEEKDAY_PATTERN + ")\\s+(?:depan|ini|besok)|hari\\s+(" + WEEKDAY_PATTERN + "))(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (weekdayComboM.find()) {
            String dayName = weekdayComboM.group(1) != null
                ? weekdayComboM.group(1)
                : (weekdayComboM.group(2) != null ? weekdayComboM.group(2) : weekdayComboM.group(3));
            Integer calDay = dayName != null ? WEEKDAY_MAP.get(dayName.toLowerCase(Locale.ROOT)) : null;
            if (calDay != null) {
                int tokStart = weekdayComboM.start() + countLeadingSpaces(weekdayComboM.group(0));
                maskSpan(workSb, tokStart, weekdayComboM.end());
                dateCandidates.add(new MatchedDateCandidate(tokStart, toDateStr(nextWeekday(calDay, todayCal))));
            }
        }

        // 5.7 Period boundaries & single relative keywords
        Matcher relM = Pattern.compile(
            "(?:^|\\s)(hari ini|today|besok|tomorrow|lusa|akhir minggu|akhir pekan|weekend|akhir bulan|akhir tahun|awal minggu|awal pekan|awal bulan|awal tahun)(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (relM.find()) {
            String kw = relM.group(1).toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
            Calendar dt = todayCal;
            if ("hari ini".equals(kw) || "today".equals(kw)) {
                dt = todayCal;
            } else if ("besok".equals(kw) || "tomorrow".equals(kw)) {
                dt = addDaysCal(todayCal, 1);
            } else if ("lusa".equals(kw)) {
                dt = addDaysCal(todayCal, 2);
            } else if ("akhir minggu".equals(kw) || "akhir pekan".equals(kw) || "weekend".equals(kw)) {
                dt = endOfCurrentWeekSaturday(todayCal);
            } else if ("akhir bulan".equals(kw)) {
                dt = endOfMonthCal(todayCal);
            } else if ("akhir tahun".equals(kw)) {
                dt = endOfYearCal(todayCal);
            } else if ("awal minggu".equals(kw) || "awal pekan".equals(kw)) {
                dt = startOfNextWeekMonday(todayCal);
            } else if ("awal bulan".equals(kw)) {
                dt = startOfNextMonthCal(todayCal);
            } else if ("awal tahun".equals(kw)) {
                dt = startOfNextYearCal(todayCal);
            }
            int tokStart = relM.start() + countLeadingSpaces(relM.group(0));
            maskSpan(workSb, tokStart, relM.end());
            dateCandidates.add(new MatchedDateCandidate(tokStart, toDateStr(dt)));
        }

        // 5.8 Standalone weekday
        Matcher wdM = Pattern.compile(
            "(?:^|\\s)(" + WEEKDAY_PATTERN + ")(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (wdM.find()) {
            Integer calDay = WEEKDAY_MAP.get(wdM.group(1).toLowerCase(Locale.ROOT));
            if (calDay != null) {
                int tokStart = wdM.start() + countLeadingSpaces(wdM.group(0));
                maskSpan(workSb, tokStart, wdM.end());
                dateCandidates.add(new MatchedDateCandidate(tokStart, toDateStr(nextWeekday(calDay, todayCal))));
            }
        }

        // 5.9 ISO / named-month / numeric dates
        Matcher isoM = Pattern.compile("(?:^|\\s)(\\d{4})-(\\d{1,2})-(\\d{1,2})(?=\\s|$)")
            .matcher(workSb.toString());
        while (isoM.find()) {
            String valid = formatValidYmd(
                Integer.parseInt(isoM.group(1)),
                Integer.parseInt(isoM.group(2)),
                Integer.parseInt(isoM.group(3))
            );
            if (valid != null) {
                int tokStart = isoM.start() + countLeadingSpaces(isoM.group(0));
                maskSpan(workSb, tokStart, isoM.end());
                dateCandidates.add(new MatchedDateCandidate(tokStart, valid));
            }
        }

        Matcher dmM = Pattern.compile(
            "(?:^|\\s)(?:tanggal\\s+|tgl\\s+)?(\\d{1,2})\\s+(" + MONTH_NAME_PATTERN + ")(?:\\s*,?\\s*(\\d{2,4}))?(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (dmM.find()) {
            int dNum = Integer.parseInt(dmM.group(1));
            Integer mNum = MONTH_NAME_MAP.get(dmM.group(2).toLowerCase(Locale.ROOT));
            boolean implicitYear = dmM.group(3) == null;
            String valid = mNum == null
                ? null
                : (implicitYear
                    ? resolveUpcomingDayMonthDate(mNum, dNum, todayCal)
                    : formatValidYmd(Integer.parseInt(dmM.group(3)), mNum, dNum));
            if (valid != null) {
                int tokStart = dmM.start() + countLeadingSpaces(dmM.group(0));
                maskSpan(workSb, tokStart, dmM.end());
                dateCandidates.add(
                    implicitYear
                        ? new MatchedDateCandidate(tokStart, valid, true, mNum, dNum)
                        : new MatchedDateCandidate(tokStart, valid)
                );
            }
        }

        Matcher mdM = Pattern.compile(
            "(?:^|\\s)(?:tanggal\\s+|tgl\\s+)?(" + MONTH_NAME_PATTERN + ")\\s+(\\d{1,2})(?:\\s*,?\\s*(\\d{2,4}))?(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (mdM.find()) {
            Integer mNum = MONTH_NAME_MAP.get(mdM.group(1).toLowerCase(Locale.ROOT));
            int dNum = Integer.parseInt(mdM.group(2));
            boolean implicitYear = mdM.group(3) == null;
            String valid = mNum == null
                ? null
                : (implicitYear
                    ? resolveUpcomingDayMonthDate(mNum, dNum, todayCal)
                    : formatValidYmd(Integer.parseInt(mdM.group(3)), mNum, dNum));
            if (valid != null) {
                int tokStart = mdM.start() + countLeadingSpaces(mdM.group(0));
                maskSpan(workSb, tokStart, mdM.end());
                dateCandidates.add(
                    implicitYear
                        ? new MatchedDateCandidate(tokStart, valid, true, mNum, dNum)
                        : new MatchedDateCandidate(tokStart, valid)
                );
            }
        }

        Matcher dmyM = Pattern.compile(
            "(?:^|\\s)(?:tanggal\\s+|tgl\\s+)?(\\d{1,2})[/-](\\d{1,2})(?:[/-](\\d{2,4}))?(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (dmyM.find()) {
            int dNum = Integer.parseInt(dmyM.group(1));
            int mNum = Integer.parseInt(dmyM.group(2));
            boolean implicitYear = dmyM.group(3) == null;
            String valid = implicitYear
                ? resolveUpcomingDayMonthDate(mNum, dNum, todayCal)
                : formatValidYmd(Integer.parseInt(dmyM.group(3)), mNum, dNum);
            if (valid != null) {
                int tokStart = dmyM.start() + countLeadingSpaces(dmyM.group(0));
                maskSpan(workSb, tokStart, dmyM.end());
                dateCandidates.add(
                    implicitYear
                        ? new MatchedDateCandidate(tokStart, valid, true, mNum, dNum)
                        : new MatchedDateCandidate(tokStart, valid)
                );
            }
        }

        Collections.sort(dateCandidates, new Comparator<MatchedDateCandidate>() {
            @Override
            public int compare(MatchedDateCandidate a, MatchedDateCandidate b) {
                return Integer.compare(a.pos, b.pos);
            }
        });
        MatchedDateCandidate winningDate =
            dateCandidates.isEmpty() ? null : dateCandidates.get(dateCandidates.size() - 1);
        String parsedDate = winningDate != null ? winningDate.dateStr : null;

        // 6. Time parsing (LAST WINS by character position, ALL matched tokens masked)
        Matcher timeM = Pattern.compile(
            "(?:^|\\s)(?:(?:jam|pukul)\\s+)?([01]?\\d|2[0-3])[:.]([0-5]\\d)(?:\\s+(" + TOD_PATTERN + "))?(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (timeM.find()) {
            String t = formatTimeWithModifier(
                Integer.parseInt(timeM.group(1)),
                timeM.group(3),
                null,
                Integer.parseInt(timeM.group(2))
            );
            int tokStart = timeM.start() + countLeadingSpaces(timeM.group(0));
            maskSpan(workSb, tokStart, timeM.end());
            timeCandidates.add(new MatchedTimeCandidate(tokStart, t));
        }

        Matcher halfM = Pattern.compile(
            "(?:^|\\s)(?:(?:jam|pukul)\\s+)?setengah\\s+(1[0-2]|[1-9])(?:\\s+(" + TOD_PATTERN + "))?(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (halfM.find()) {
            int targetH = Integer.parseInt(halfM.group(1));
            int baseH = (targetH == 1) ? 12 : (targetH - 1);
            String t = formatTimeWithModifier(baseH, halfM.group(2), null, 30);
            int tokStart = halfM.start() + countLeadingSpaces(halfM.group(0));
            maskSpan(workSb, tokStart, halfM.end());
            timeCandidates.add(new MatchedTimeCandidate(tokStart, t));
        }

        Matcher hTodM = Pattern.compile(
            "(?:^|\\s)(?:(?:jam|pukul)\\s+)?([01]?\\d|2[0-3])\\s+(" + TOD_PATTERN + ")(?:\\s+(lebih|lewat|kurang)\\s+([0-5]?\\d)(?:\\s*(?:menit|mnt))?)?(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (hTodM.find()) {
            int off = hTodM.group(4) != null ? Integer.parseInt(hTodM.group(4)) : 0;
            String t = formatTimeWithModifier(
                Integer.parseInt(hTodM.group(1)),
                hTodM.group(2),
                hTodM.group(3),
                off
            );
            int tokStart = hTodM.start() + countLeadingSpaces(hTodM.group(0));
            maskSpan(workSb, tokStart, hTodM.end());
            timeCandidates.add(new MatchedTimeCandidate(tokStart, t));
        }

        Matcher hOffsetTodM = Pattern.compile(
            "(?:^|\\s)(?:(?:jam|pukul)\\s+)?([01]?\\d|2[0-3])\\s+(lebih|lewat|kurang)\\s+([0-5]?\\d)(?:\\s*(?:menit|mnt))?\\s+(" + TOD_PATTERN + ")(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (hOffsetTodM.find()) {
            String t = formatTimeWithModifier(
                Integer.parseInt(hOffsetTodM.group(1)),
                hOffsetTodM.group(4),
                hOffsetTodM.group(2),
                Integer.parseInt(hOffsetTodM.group(3))
            );
            int tokStart = hOffsetTodM.start() + countLeadingSpaces(hOffsetTodM.group(0));
            maskSpan(workSb, tokStart, hOffsetTodM.end());
            timeCandidates.add(new MatchedTimeCandidate(tokStart, t));
        }

        Matcher jamOffsetM = Pattern.compile(
            "(?:^|\\s)(?:jam|pukul)\\s+([01]?\\d|2[0-3])\\s+(lebih|lewat|kurang)\\s+([0-5]?\\d)(?:\\s*(?:menit|mnt))?(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (jamOffsetM.find()) {
            String t = formatTimeWithModifier(
                Integer.parseInt(jamOffsetM.group(1)),
                null,
                jamOffsetM.group(2),
                Integer.parseInt(jamOffsetM.group(3))
            );
            int tokStart = jamOffsetM.start() + countLeadingSpaces(jamOffsetM.group(0));
            maskSpan(workSb, tokStart, jamOffsetM.end());
            timeCandidates.add(new MatchedTimeCandidate(tokStart, t));
        }

        Matcher jamM = Pattern.compile(
            "(?:^|\\s)(?:jam|pukul)\\s+([01]?\\d|2[0-3])(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (jamM.find()) {
            int hh = Integer.parseInt(jamM.group(1));
            String t = String.format(Locale.US, "%02d:00", hh);
            int tokStart = jamM.start() + countLeadingSpaces(jamM.group(0));
            maskSpan(workSb, tokStart, jamM.end());
            timeCandidates.add(new MatchedTimeCandidate(tokStart, t));
        }

        Matcher todM = Pattern.compile(
            "(?:^|\\s)(" + TOD_PATTERN + ")(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(workSb.toString());
        while (todM.find()) {
            String tod = todM.group(1).toLowerCase(Locale.ROOT);
            String t = "pagi".equals(tod) ? "08:00"
                : ("siang".equals(tod) ? "12:00"
                : (("sore".equals(tod) || "petang".equals(tod)) ? "16:00" : "19:30"));
            int tokStart = todM.start() + countLeadingSpaces(todM.group(0));
            maskSpan(workSb, tokStart, todM.end());
            timeCandidates.add(new MatchedTimeCandidate(tokStart, t));
        }

        working = workSb.toString();

        Collections.sort(timeCandidates, new Comparator<MatchedTimeCandidate>() {
            @Override
            public int compare(MatchedTimeCandidate a, MatchedTimeCandidate b) {
                return Integer.compare(a.pos, b.pos);
            }
        });
        String parsedTime = timeCandidates.isEmpty() ? null : timeCandidates.get(timeCandidates.size() - 1).timeStr;

        // 7. Resolve schedule using configurable default date/time
        // Date, time, OR recurrence defaults to Deadline unless reminder keyword is present.
        String[] defDateTime = snapshot != null
            ? snapshot.resolveDefaultDateTime()
            : new String[]{ todayStr, "09:00" };
        String defDate = defDateTime[0];
        String defTime = defDateTime[1];
        String resolvedTime = parsedTime != null ? parsedTime : defTime;
        String effectiveDate = parsedDate != null
            ? parsedDate
            : (recurrenceAnchorDate != null
                ? recurrenceAnchorDate
                : ((parsedTime != null || out.recurrence != null) ? todayStr : defDate));

        if (
            winningDate != null &&
            winningDate.hasImplicitYear &&
            todayStr.equals(effectiveDate) &&
            isDateTimePastOrNow(effectiveDate, resolvedTime, todayCal)
        ) {
            String nextValid = resolveNextYearSameMonthDay(
                winningDate.implicitMonth,
                winningDate.implicitDay,
                todayCal.get(Calendar.YEAR)
            );
            if (nextValid != null) {
                effectiveDate = nextValid;
            }
        } else if (
            parsedDate == null &&
            out.recurrence == null &&
            todayStr.equals(effectiveDate) &&
            isDateTimePastOrNow(effectiveDate, resolvedTime, todayCal)
        ) {
            effectiveDate = toDateStr(addDaysCal(todayCal, 1));
        }

        if (explicitNoDeadline) {
            out.explicitSchedule = "none";
        } else if (explicitReminder && !explicitDeadlineWord) {
            out.hasReminder = true;
            out.reminderDate = effectiveDate;
            out.reminderTime = resolvedTime;
            out.explicitSchedule = "reminder";
        } else if (explicitDeadlineWord || parsedDate != null || parsedTime != null || out.recurrence != null) {
            out.hasDeadline = true;
            out.dueDate = effectiveDate;
            out.dueTime = resolvedTime;
            out.explicitSchedule = "deadline";
        }

        // 7B. Bare hashtag matching against registered hashtags (attach tag WITHOUT stripping word from title)
        if (snapshot != null && snapshot.knownTags != null && !snapshot.knownTags.isEmpty()) {
            List<String> sortedTags = new ArrayList<>(snapshot.knownTags);
            Collections.sort(sortedTags, new Comparator<String>() {
                @Override
                public int compare(String a, String b) {
                    return Integer.compare(b != null ? b.length() : 0, a != null ? a.length() : 0);
                }
            });
            for (String tg : sortedTags) {
                if (out.tags.size() >= MAX_TAGS) break;
                String cleanTag = normalizeTag(tg);
                if (cleanTag.isEmpty() || out.tags.contains(cleanTag)) continue;
                Matcher bareTagMatcher = buildPhrasePattern(cleanTag).matcher(working);
                if (bareTagMatcher.find()) {
                    out.tags.add(cleanTag);
                }
            }
        }

        String cleanTitle = working.replaceAll("\\s+", " ").trim();
        String baseTitle = cleanTitle.isEmpty() ? rawInput.trim() : cleanTitle;
        out.title = smartTitleCase(baseTitle);
        return out;
    }

    public static String formatDisplayDateId(String dateStr, String timeStr) {
        if (dateStr == null || dateStr.trim().isEmpty()) return "Tanpa Deadline";
        try {
            SimpleDateFormat inFmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            Date dt = inFmt.parse(dateStr.trim());
            if (dt == null) return dateStr;
            Locale idLocale = Locale.forLanguageTag("id-ID");
            SimpleDateFormat outFmt = new SimpleDateFormat("EEE, d MMM yyyy", idLocale);
            String base = outFmt.format(dt);
            if (timeStr != null && !timeStr.trim().isEmpty()) {
                return base + " · " + timeStr.trim();
            }
            return base;
        } catch (Exception ignored) {
            return (timeStr != null && !timeStr.isEmpty()) ? (dateStr + " · " + timeStr) : dateStr;
        }
    }

    public static String getRecurrenceLabel(String rec) {
        return getRecurrenceLabel(rec, 1, "days");
    }

    public static String getRecurrenceLabel(String rec, int customVal, String customUnit) {
        if ("daily".equals(rec)) return "Harian";
        if ("weekly".equals(rec)) return "Mingguan";
        if ("monthly".equals(rec)) return "Bulanan";
        if ("yearly".equals(rec)) return "Tahunan";
        if ("custom".equals(rec)) {
            int n = Math.max(1, customVal);
            String u = "Hari";
            if ("weeks".equals(customUnit)) u = "Minggu";
            else if ("months".equals(customUnit)) u = "Bulan";
            else if ("years".equals(customUnit)) u = "Tahun";
            return "Tiap " + n + " " + u;
        }
        return "";
    }

    public static String getPriorityLabel(String prio) {
        if ("critical".equals(prio)) return "Kritis";
        if ("high".equals(prio)) return "Tinggi";
        if ("low".equals(prio)) return "Rendah";
        return "Sedang";
    }
}
