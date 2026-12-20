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
    public static class ParsedResult {
        public String title = "";
        public String category; // nullable when not matched
        public String subcategory = "";
        public String priority; // nullable when not specified
        public String recurrence; // nullable when not specified ("daily","weekly","monthly","yearly")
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

    private static Calendar nextWeekday(int targetCalendarDay) {
        Calendar cal = Calendar.getInstance();
        int current = cal.get(Calendar.DAY_OF_WEEK);
        int diff = (targetCalendarDay - current + 7) % 7;
        if (diff == 0) diff = 7;
        cal.add(Calendar.DAY_OF_MONTH, diff);
        return cal;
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

    private static String normalizeTag(String raw) {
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
                if (!cleanTag.isEmpty() && !out.tags.contains(cleanTag)) {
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

        // 3. Recurrence parsing
        String[][] recDefs = {
            { "(?:^|\\s)(?:setiap hari|tiap hari|harian|daily)(?=\\s|$)", "daily" },
            { "(?:^|\\s)(?:setiap minggu|tiap minggu|mingguan|weekly)(?=\\s|$)", "weekly" },
            { "(?:^|\\s)(?:setiap bulan|tiap bulan|bulanan|monthly)(?=\\s|$)", "monthly" },
            { "(?:^|\\s)(?:setiap tahun|tiap tahun|tahunan|yearly)(?=\\s|$)", "yearly" },
        };
        for (String[] def : recDefs) {
            Matcher rm = Pattern.compile(def[0], Pattern.CASE_INSENSITIVE).matcher(working);
            if (rm.find()) {
                out.recurrence = def[1];
                working = working.substring(0, rm.start()) + " " + working.substring(rm.end());
                break;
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
            "(?:^|\\s)(ingatkan|ingatin|reminder|pengingat|remind)(?=\\s|$)",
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

        // 5. Date parsing
        String parsedDate = null;
        Calendar todayCal = Calendar.getInstance();
        String todayStr = toDateStr(todayCal);

        Matcher nextWeekM = Pattern.compile(
            "(?:^|\\s)(minggu depan|pekan depan|next week)(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(working);
        Matcher weekdayComboM = Pattern.compile(
            "(?:^|\\s)(?:(?:besok|tomorrow)\\s+(?:hari\\s+)?(" + WEEKDAY_PATTERN + ")|(" + WEEKDAY_PATTERN + ")\\s+(?:depan|ini|besok)|hari\\s+(" + WEEKDAY_PATTERN + "))(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(working);
        Matcher relM = Pattern.compile(
            "(?:^|\\s)(hari ini|today|besok|tomorrow|lusa|akhir pekan|weekend)(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(working);

        if (nextWeekM.find()) {
            Calendar c = Calendar.getInstance();
            c.add(Calendar.DAY_OF_MONTH, 7);
            parsedDate = toDateStr(c);
            working = working.substring(0, nextWeekM.start()) + " " + working.substring(nextWeekM.end());
        } else if (weekdayComboM.find()) {
            String dayName = weekdayComboM.group(1) != null
                ? weekdayComboM.group(1)
                : (weekdayComboM.group(2) != null ? weekdayComboM.group(2) : weekdayComboM.group(3));
            Integer calDay = dayName != null ? WEEKDAY_MAP.get(dayName.toLowerCase(Locale.ROOT)) : null;
            if (calDay != null) {
                parsedDate = toDateStr(nextWeekday(calDay));
                working = working.substring(0, weekdayComboM.start()) + " " + working.substring(weekdayComboM.end());
            }
        } else if (relM.find()) {
            String kw = relM.group(1).toLowerCase(Locale.ROOT);
            if ("hari ini".equals(kw) || "today".equals(kw)) {
                parsedDate = todayStr;
            } else if ("besok".equals(kw) || "tomorrow".equals(kw)) {
                Calendar c = Calendar.getInstance();
                c.add(Calendar.DAY_OF_MONTH, 1);
                parsedDate = toDateStr(c);
            } else if ("lusa".equals(kw)) {
                Calendar c = Calendar.getInstance();
                c.add(Calendar.DAY_OF_MONTH, 2);
                parsedDate = toDateStr(c);
            } else {
                parsedDate = toDateStr(nextWeekday(Calendar.SATURDAY));
            }
            working = working.substring(0, relM.start()) + " " + working.substring(relM.end());
        } else {
            Matcher nDaysM = Pattern.compile(
                "(?:^|\\s)(\\d{1,3})\\s*hari(?:\\s+lagi)?(?=\\s|$)",
                Pattern.CASE_INSENSITIVE
            ).matcher(working);
            if (nDaysM.find()) {
                int add = Integer.parseInt(nDaysM.group(1));
                Calendar c = Calendar.getInstance();
                c.add(Calendar.DAY_OF_MONTH, add);
                parsedDate = toDateStr(c);
                working = working.substring(0, nDaysM.start()) + " " + working.substring(nDaysM.end());
            } else {
                Matcher wdM = Pattern.compile(
                    "(?:^|\\s)(" + WEEKDAY_PATTERN + ")(?=\\s|$)",
                    Pattern.CASE_INSENSITIVE
                ).matcher(working);
                if (wdM.find()) {
                    Integer calDay = WEEKDAY_MAP.get(wdM.group(1).toLowerCase(Locale.ROOT));
                    if (calDay != null) {
                        parsedDate = toDateStr(nextWeekday(calDay));
                        working = working.substring(0, wdM.start()) + " " + working.substring(wdM.end());
                    }
                } else {
                    Matcher isoM = Pattern.compile(
                        "(?:^|\\s)(\\d{4})-(\\d{1,2})-(\\d{1,2})(?=\\s|$)"
                    ).matcher(working);
                    if (isoM.find()) {
                        String valid = formatValidYmd(
                            Integer.parseInt(isoM.group(1)),
                            Integer.parseInt(isoM.group(2)),
                            Integer.parseInt(isoM.group(3))
                        );
                        if (valid != null) {
                            parsedDate = valid;
                            working = working.substring(0, isoM.start()) + " " + working.substring(isoM.end());
                        }
                    }

                    if (parsedDate == null) {
                        Matcher dmM = Pattern.compile(
                            "(?:^|\\s)(?:tanggal\\s+|tgl\\s+)?(\\d{1,2})\\s+(" + MONTH_NAME_PATTERN + ")(?:\\s*,?\\s*(\\d{2,4}))?(?=\\s|$)",
                            Pattern.CASE_INSENSITIVE
                        ).matcher(working);
                        if (dmM.find()) {
                            Integer mNum = MONTH_NAME_MAP.get(dmM.group(2).toLowerCase(Locale.ROOT));
                            int yNum = dmM.group(3) != null ? Integer.parseInt(dmM.group(3)) : todayCal.get(Calendar.YEAR);
                            String valid = mNum != null
                                ? formatValidYmd(yNum, mNum, Integer.parseInt(dmM.group(1)))
                                : null;
                            if (valid != null) {
                                parsedDate = valid;
                                working = working.substring(0, dmM.start()) + " " + working.substring(dmM.end());
                            }
                        }
                    }

                    if (parsedDate == null) {
                        Matcher mdM = Pattern.compile(
                            "(?:^|\\s)(?:tanggal\\s+|tgl\\s+)?(" + MONTH_NAME_PATTERN + ")\\s+(\\d{1,2})(?:\\s*,?\\s*(\\d{2,4}))?(?=\\s|$)",
                            Pattern.CASE_INSENSITIVE
                        ).matcher(working);
                        if (mdM.find()) {
                            Integer mNum = MONTH_NAME_MAP.get(mdM.group(1).toLowerCase(Locale.ROOT));
                            int yNum = mdM.group(3) != null ? Integer.parseInt(mdM.group(3)) : todayCal.get(Calendar.YEAR);
                            String valid = mNum != null
                                ? formatValidYmd(yNum, mNum, Integer.parseInt(mdM.group(2)))
                                : null;
                            if (valid != null) {
                                parsedDate = valid;
                                working = working.substring(0, mdM.start()) + " " + working.substring(mdM.end());
                            }
                        }
                    }

                    if (parsedDate == null) {
                        Matcher dmyM = Pattern.compile(
                            "(?:^|\\s)(?:tanggal\\s+|tgl\\s+)?(\\d{1,2})[/-](\\d{1,2})(?:[/-](\\d{2,4}))?(?=\\s|$)",
                            Pattern.CASE_INSENSITIVE
                        ).matcher(working);
                        if (dmyM.find()) {
                            int yNum = dmyM.group(3) != null ? Integer.parseInt(dmyM.group(3)) : todayCal.get(Calendar.YEAR);
                            String valid = formatValidYmd(
                                yNum,
                                Integer.parseInt(dmyM.group(2)),
                                Integer.parseInt(dmyM.group(1))
                            );
                            if (valid != null) {
                                parsedDate = valid;
                                working = working.substring(0, dmyM.start()) + " " + working.substring(dmyM.end());
                            }
                        }
                    }
                }
            }
        }

        // 6. Time parsing (supports HH:MM [tod], H <tod> [lebih/lewat/kurang M menit], H lebih/kurang M <tod>, setengah H <tod>, jam H, standalone tod)
        String parsedTime = null;
        Matcher timeM = Pattern.compile(
            "(?:^|\\s)(?:(?:jam|pukul)\\s+)?([01]?\\d|2[0-3])[:.]([0-5]\\d)(?:\\s+(" + TOD_PATTERN + "))?(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        ).matcher(working);
        if (timeM.find()) {
            parsedTime = formatTimeWithModifier(
                Integer.parseInt(timeM.group(1)),
                timeM.group(3),
                null,
                Integer.parseInt(timeM.group(2))
            );
            working = working.substring(0, timeM.start()) + " " + working.substring(timeM.end());
        } else {
            Matcher halfM = Pattern.compile(
                "(?:^|\\s)(?:(?:jam|pukul)\\s+)?setengah\\s+(1[0-2]|[1-9])(?:\\s+(" + TOD_PATTERN + "))?(?=\\s|$)",
                Pattern.CASE_INSENSITIVE
            ).matcher(working);
            if (halfM.find()) {
                int targetH = Integer.parseInt(halfM.group(1));
                int baseH = (targetH == 1) ? 12 : (targetH - 1);
                parsedTime = formatTimeWithModifier(baseH, halfM.group(2), null, 30);
                working = working.substring(0, halfM.start()) + " " + working.substring(halfM.end());
            } else {
                Matcher hTodM = Pattern.compile(
                    "(?:^|\\s)(?:(?:jam|pukul)\\s+)?([01]?\\d|2[0-3])\\s+(" + TOD_PATTERN + ")(?:\\s+(lebih|lewat|kurang)\\s+([0-5]?\\d)(?:\\s*(?:menit|mnt))?)?(?=\\s|$)",
                    Pattern.CASE_INSENSITIVE
                ).matcher(working);
                if (hTodM.find()) {
                    int off = hTodM.group(4) != null ? Integer.parseInt(hTodM.group(4)) : 0;
                    parsedTime = formatTimeWithModifier(
                        Integer.parseInt(hTodM.group(1)),
                        hTodM.group(2),
                        hTodM.group(3),
                        off
                    );
                    working = working.substring(0, hTodM.start()) + " " + working.substring(hTodM.end());
                } else {
                    Matcher hOffsetTodM = Pattern.compile(
                        "(?:^|\\s)(?:(?:jam|pukul)\\s+)?([01]?\\d|2[0-3])\\s+(lebih|lewat|kurang)\\s+([0-5]?\\d)(?:\\s*(?:menit|mnt))?\\s+(" + TOD_PATTERN + ")(?=\\s|$)",
                        Pattern.CASE_INSENSITIVE
                    ).matcher(working);
                    if (hOffsetTodM.find()) {
                        parsedTime = formatTimeWithModifier(
                            Integer.parseInt(hOffsetTodM.group(1)),
                            hOffsetTodM.group(4),
                            hOffsetTodM.group(2),
                            Integer.parseInt(hOffsetTodM.group(3))
                        );
                        working = working.substring(0, hOffsetTodM.start()) + " " + working.substring(hOffsetTodM.end());
                    } else {
                        Matcher jamOffsetM = Pattern.compile(
                            "(?:^|\\s)(?:jam|pukul)\\s+([01]?\\d|2[0-3])\\s+(lebih|lewat|kurang)\\s+([0-5]?\\d)(?:\\s*(?:menit|mnt))?(?=\\s|$)",
                            Pattern.CASE_INSENSITIVE
                        ).matcher(working);
                        if (jamOffsetM.find()) {
                            parsedTime = formatTimeWithModifier(
                                Integer.parseInt(jamOffsetM.group(1)),
                                null,
                                jamOffsetM.group(2),
                                Integer.parseInt(jamOffsetM.group(3))
                            );
                            working = working.substring(0, jamOffsetM.start()) + " " + working.substring(jamOffsetM.end());
                        } else {
                            Matcher jamM = Pattern.compile(
                                "(?:^|\\s)(?:jam|pukul)\\s+([01]?\\d|2[0-3])(?=\\s|$)",
                                Pattern.CASE_INSENSITIVE
                            ).matcher(working);
                            if (jamM.find()) {
                                int hh = Integer.parseInt(jamM.group(1));
                                parsedTime = String.format(Locale.US, "%02d:00", hh);
                                working = working.substring(0, jamM.start()) + " " + working.substring(jamM.end());
                            } else {
                                Matcher todM = Pattern.compile(
                                    "(?:^|\\s)(" + TOD_PATTERN + ")(?=\\s|$)",
                                    Pattern.CASE_INSENSITIVE
                                ).matcher(working);
                                if (todM.find()) {
                                    String tod = todM.group(1).toLowerCase(Locale.ROOT);
                                    if ("pagi".equals(tod)) parsedTime = "08:00";
                                    else if ("siang".equals(tod)) parsedTime = "12:00";
                                    else if ("sore".equals(tod) || "petang".equals(tod)) parsedTime = "16:00";
                                    else parsedTime = "19:30";
                                    working = working.substring(0, todM.start()) + " " + working.substring(todM.end());
                                }
                            }
                        }
                    }
                }
            }
        }

        // 7. Resolve schedule using configurable default date/time
        String[] defDateTime = snapshot != null
            ? snapshot.resolveDefaultDateTime()
            : new String[]{ todayStr, "09:00" };
        String defDate = defDateTime[0];
        String defTime = defDateTime[1];

        if (explicitNoDeadline) {
            out.explicitSchedule = "none";
        } else if (explicitReminder && !explicitDeadlineWord) {
            out.hasReminder = true;
            out.reminderDate = parsedDate != null ? parsedDate : (parsedTime != null ? todayStr : defDate);
            out.reminderTime = parsedTime != null ? parsedTime : defTime;
            out.explicitSchedule = "reminder";
        } else if (explicitDeadlineWord || parsedDate != null || parsedTime != null) {
            out.hasDeadline = true;
            out.dueDate = parsedDate != null ? parsedDate : (parsedTime != null ? todayStr : defDate);
            out.dueTime = parsedTime != null ? parsedTime : defTime;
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
        if ("daily".equals(rec)) return "Harian";
        if ("weekly".equals(rec)) return "Mingguan";
        if ("monthly".equals(rec)) return "Bulanan";
        if ("yearly".equals(rec)) return "Tahunan";
        return "";
    }

    public static String getPriorityLabel(String prio) {
        if ("critical".equals(prio)) return "Kritis";
        if ("high".equals(prio)) return "Tinggi";
        if ("low".equals(prio)) return "Rendah";
        return "Sedang";
    }
}
