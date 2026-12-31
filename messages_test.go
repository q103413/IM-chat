package main

import (
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"testing"
)

func TestHistoryRejectsInvalidFilters(t *testing.T) {
	for _, params := range []string{
		"", "room=0", "room=abc&q=test", "room=-1", "room=2147483648",
		"room=0&room=5&mode=stars", "room=5&mode=unknown", "room=5&q=%00",
		"room=5&before=-1", "room=5&after=0", "room=5&id=1&after=2",
		"room=5&before=2&after=1", "room=5&after=1&after=2", "mode=files&id=1",
		"room=5&before=9223372036854775808",
	} {
		r := httptest.NewRequest("GET", "/api/messages?"+params, nil)
		w := httptest.NewRecorder()
		history(w, r, 7)
		if w.Code != 400 {
			t.Errorf("%q: got %d, want 400", params, w.Code)
		}
	}
}

func TestHistoryBindsFilters(t *testing.T) {
	const term = "旅途的 100%_ '照片'"
	for _, tc := range []struct {
		cursor, order string
	}{
		{"before", "DESC"},
		{"after", "ASC"},
		{"id", "DESC"},
	} {
		params := url.Values{"q": {term}, "room": {"12"}, tc.cursor: {"4294967297"}}
		sql, args, err := historyQuery(params, 7)
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(sql, term) || !slices.Equal(args, []any{7, 12, term, int64(4294967297)}) {
			t.Errorf("%s: expected bound room, text and 64-bit cursor, got %v", tc.cursor, args)
		}
		if !strings.HasSuffix(sql, "ORDER BY m.id "+tc.order) {
			t.Errorf("%s: expected %s order", tc.cursor, tc.order)
		}
	}
}
