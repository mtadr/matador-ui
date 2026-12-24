"use client"

import React, { useState, useEffect, useMemo } from 'react';
import { format, parseISO, isToday, isTomorrow, isYesterday } from 'date-fns';
import type { EconomicEvent, EconomicCalendarDay } from '@/types/economic-events';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';

export function EconomicCalendar() {
  const [calendarData, setCalendarData] = useState<EconomicCalendarDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<string>('');

  const { abortableFetch } = useAbortableFetch();

  useEffect(() => {
    const fetchEvents = async () => {
      try {
        const response = await abortableFetch('/api/economic-calendar');
        if (response.ok) {
          const result = await response.json();
          setCalendarData(result.data || []);
        }
      } catch (error) {
        if (isAbortError(error)) return;
        console.error('Error fetching economic events:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchEvents();
  }, [abortableFetch]);

  // Group events by date and flatten
  const eventsByDate: { [key: string]: { events: EconomicEvent[], dateStr: string } } = {};

  calendarData.forEach(dayData => {
    dayData.data.forEach(event => {
      const eventDate = event.date.split('T')[0]; // Get just the date part
      if (!eventsByDate[eventDate]) {
        eventsByDate[eventDate] = { events: [], dateStr: eventDate };
      }
      eventsByDate[eventDate].events.push(event);
    });
  });

  // Convert to array and sort by date
  const sortedDates = Object.keys(eventsByDate).sort();

  // Local Sunday of next week — the boundary the "Next week" divider sits on.
  // The API serves a two-week window, so on Friday the coming week's days are
  // already tabs here; without a marker they read as more of this week.
  const nextWeekKey = useMemo(() => {
    const sunday = new Date();
    sunday.setDate(sunday.getDate() - sunday.getDay() + 7);
    return format(sunday, 'yyyy-MM-dd');
  }, []);
  const hasNextWeek = sortedDates.some(d => d >= nextWeekKey);

  // Set initial active tab if not set - using useEffect properly.
  // Default to today; if today has no events, fall back to the next
  // upcoming date, then to the most recent past date.
  useEffect(() => {
    if (sortedDates.length > 0 && !activeTab) {
      const todayKey = format(new Date(), 'yyyy-MM-dd');
      const initial = sortedDates.includes(todayKey)
        ? todayKey
        : sortedDates.find(d => d > todayKey) ?? sortedDates[sortedDates.length - 1];
      setActiveTab(initial);
    }
  }, [sortedDates, activeTab]);

  const formatTabDate = (dateString: string) => {
    try {
      const date = parseISO(dateString);
      if (isToday(date)) return 'Today';
      if (isTomorrow(date)) return 'Tomorrow';
      if (isYesterday(date)) return 'Yesterday';
      return format(date, 'EEE d');
    } catch {
      return dateString;
    }
  };

  const formatTime = (dateString: string) => {
    try {
      return format(parseISO(dateString), 'HH:mm');
    } catch {
      return '';
    }
  };

  const getImpactDot = (impact: string) => {
    const colors: { [key: string]: string } = {
      'High': 'bg-[#f43f5e]',
      'Medium': 'bg-[#f97316]',
      'Low': 'bg-primary'
    };
    return colors[impact] || 'bg-muted-foreground/40';
  };

  if (loading) {
    return (
      <div className="bg-panel rounded-[18px] p-4">
        <div className="flex items-baseline gap-2.5 mb-3">
          <span className="text-[15px] font-bold text-foreground">Economic events</span>
          <span className="text-[11.5px] text-card-sub">High/Medium · US</span>
        </div>
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-12 bg-elevated rounded-xl animate-pulse"></div>
          ))}
        </div>
      </div>
    );
  }

  const activeEvents = activeTab ? eventsByDate[activeTab]?.events || [] : [];

  return (
    <div className="bg-panel rounded-[18px] p-4">
      <div className="flex items-baseline gap-2.5 mb-3">
        <span className="text-[15px] font-bold text-foreground">Economic events</span>
        <span className="text-[11.5px] text-card-sub">High/Medium · US</span>
      </div>

      {/* Tab Navigation - Horizontal scroll on mobile, wrapped on desktop */}
      <div className="flex mb-3 overflow-x-auto md:flex-wrap no-scrollbar">
        <div className="inline-flex items-center bg-elevated rounded-xl p-1 flex-nowrap md:flex-wrap min-w-max md:min-w-0">
          {sortedDates.map((dateKey, i) => (
            <React.Fragment key={dateKey}>
              {dateKey >= nextWeekKey && (i === 0 || sortedDates[i - 1] < nextWeekKey) && (
                <span className="px-2 text-micro font-semibold uppercase tracking-wide text-card-sub whitespace-nowrap flex-shrink-0">
                  Next week
                </span>
              )}
              <button
                onClick={() => setActiveTab(dateKey)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-[10px] transition-colors whitespace-nowrap flex-shrink-0 ${
                  activeTab === dateKey
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {formatTabDate(dateKey)}
              </button>
            </React.Fragment>
          ))}
        </div>
      </div>

      {!hasNextWeek && sortedDates.length > 0 && (
        <div className="-mt-1 mb-3 text-[11px] text-card-sub">
          Next week publishes over the weekend.
        </div>
      )}

      {/* Events Content */}
      <div className="space-y-0.5">
        {activeEvents.length === 0 ? (
          <div className="text-muted-foreground text-sm text-center py-4">
            No high/medium impact US events for this date
          </div>
        ) : (
          activeEvents.map((event, idx) => (
            <div key={idx} className="flex justify-between items-center gap-3 min-h-[54px] px-2.5 py-1.5 rounded-xl hover:bg-hover transition-colors">
              <div className="min-w-0">
                <div className="text-[13.5px] text-foreground font-semibold">{event.event}</div>
                <div className="text-meta font-mono text-card-sub flex items-center gap-2 mt-1">
                  <span>{formatTime(event.date)}</span>
                  <span>{event.currency}</span>
                  <span>{event.country}</span>
                  <div className={`w-1.5 h-1.5 rounded-full ${getImpactDot(event.impact)}`}></div>
                </div>
              </div>
              <div className="text-right shrink-0">
                {(event.previous !== null || event.estimate !== null) && (
                  <div className="text-meta font-mono space-y-1">
                    {event.previous !== null && <div className="text-card-sub">Prev: {event.previous}</div>}
                    {event.estimate !== null && <div className="text-muted-foreground">Est: {event.estimate}</div>}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
