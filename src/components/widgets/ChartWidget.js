'use client';
import { useState, useEffect, useRef } from 'react';

export default function ChartWidget({ config = {} }) {
    const { symbol = 'SPY', timeframe = '1Day' } = config;
    const containerRef = useRef(null);
    const chartRef = useRef(null);

    useEffect(() => {
        if (!containerRef.current) return;
        let disposed = false;

        import('lightweight-charts').then(({ createChart }) => {
            if (disposed || !containerRef.current) return;

            const chart = createChart(containerRef.current, {
                width: containerRef.current.clientWidth,
                height: containerRef.current.clientHeight,
                layout: { background: { color: 'transparent' }, textColor: '#9ca3af' },
                grid: { vertLines: { color: 'rgba(255,255,255,0.04)' }, horzLines: { color: 'rgba(255,255,255,0.04)' } },
                timeScale: { borderColor: 'rgba(255,255,255,0.1)' },
                rightPriceScale: { borderColor: 'rgba(255,255,255,0.1)' },
            });
            chartRef.current = chart;

            const series = chart.addCandlestickSeries({
                upColor: '#22c55e', downColor: '#ef4444',
                borderUpColor: '#22c55e', borderDownColor: '#ef4444',
                wickUpColor: '#22c55e', wickDownColor: '#ef4444',
            });

            fetch(`/api/alpaca/bars?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}&limit=200`)
                .then(r => r.json())
                .then(data => {
                    if (disposed) return;
                    const bars = (data.bars || []).map(b => ({
                        time: b.t.split('T')[0],
                        open: b.o, high: b.h, low: b.l, close: b.c,
                    }));
                    if (bars.length) series.setData(bars);
                    chart.timeScale().fitContent();
                })
                .catch(() => {});
        });

        return () => {
            disposed = true;
            chartRef.current?.remove();
            chartRef.current = null;
        };
    }, [symbol, timeframe]);

    return (
        <div style={{ width: '100%', height: '100%', minHeight: 150 }}>
            <div style={{ fontSize: 11, color: 'var(--text-tertiary)', padding: '4px 0' }}>
                {symbol} · {timeframe}
            </div>
            <div ref={containerRef} style={{ width: '100%', height: 'calc(100% - 24px)' }} />
        </div>
    );
}
