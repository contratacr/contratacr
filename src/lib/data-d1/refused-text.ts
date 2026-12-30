/** Whether it has a zero character or half of a pair: Supabase refuses it (22P05, 22P02) and D1 would not. Apart, for whoever loads nothing else of the copies. */
export const refusedText=(x:unknown)=>/(?:^|[^\\])(?:\\\\)*\\u(?:0000|d[89a-f][0-9a-f]{2})/i.test(JSON.stringify(x));
