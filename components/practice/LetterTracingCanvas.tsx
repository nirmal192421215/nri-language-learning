import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native';
import { Colors, Fonts, Radius } from '../KidsTheme';

const BRUSH_COLORS = ['#10B981', '#0EA5E9', '#8B5CF6', '#F97316', '#EC4899'];
const CANVAS_SIZE = 280;

type Props = {
  letter: string;
  sound: string;
  onComplete?: () => void;
};

export default function LetterTracingCanvas({ letter, sound, onComplete }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const strokeDistanceRef = useRef(0);

  const [brushColor, setBrushColor] = useState(BRUSH_COLORS[0]);
  const [strokePct, setStrokePct] = useState(0);
  const [completed, setCompleted] = useState(false);

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    strokeDistanceRef.current = 0;
    setStrokePct(0);
    setCompleted(false);
  };

  useEffect(() => {
    if (Platform.OS === 'web') clearCanvas();
  }, [letter]);

  if (Platform.OS !== 'web') {
    return (
      <View style={styles.nativeCard}>
        <Text style={styles.nativeLetter}>{letter}</Text>
        <Text style={styles.nativeHint}>
          Trace &ldquo;{letter}&rdquo; (/{sound}/) in the air with your finger, or open on web to draw on the canvas!
        </Text>
      </View>
    );
  }

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = e.currentTarget.width / rect.width;
    const scaleY = e.currentTarget.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    lastPointRef.current = getCoords(e);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current || !lastPointRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const next = getCoords(e);
    const prev = lastPointRef.current;

    ctx.strokeStyle = brushColor;
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(next.x, next.y);
    ctx.stroke();

    const dist = Math.hypot(next.x - prev.x, next.y - prev.y);
    strokeDistanceRef.current += dist;
    lastPointRef.current = next;

    const pct = Math.min(100, Math.round((strokeDistanceRef.current / 280) * 100));
    setStrokePct(pct);
    if (pct >= 100 && !completed) {
      setCompleted(true);
      onComplete?.();
    }
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>✍️ Trace &ldquo;{letter}&rdquo; (/{sound}/)</Text>

      <View style={styles.canvasWrap}>
        {/* Writing guide lines + faint ghost character behind the canvas */}
        <View style={styles.guideLayer} pointerEvents="none">
          <View style={[styles.guideLine, { top: '22%' }]} />
          <View style={[styles.guideLine, styles.guideLineDashed, { top: '50%' }]} />
          <View style={[styles.guideLine, { top: '78%' }]} />
          <Text style={styles.ghostLetter}>{letter}</Text>
        </View>

        <canvas
          ref={canvasRef}
          width={CANVAS_SIZE}
          height={CANVAS_SIZE}
          aria-label={`Trace the letter ${letter}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerUp}
          style={{
            width: CANVAS_SIZE,
            height: CANVAS_SIZE,
            touchAction: 'none',
            cursor: 'crosshair',
            position: 'relative',
            zIndex: 2,
          }}
        />
      </View>

      {/* Progress bar */}
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            {
              width: `${strokePct}%` as any,
              backgroundColor: completed ? Colors.green : brushColor,
            },
          ]}
        />
      </View>

      <Text style={[styles.statusText, completed && { color: Colors.greenDark }]}>
        {completed ? 'Awesome tracing! +5 XP earned! 🎉' : `Keep tracing (${strokePct}%)`}
      </Text>

      {/* Color picker & Clear */}
      <View style={styles.toolbar}>
        <View style={styles.colorRow}>
          {BRUSH_COLORS.map((color) => (
            <Pressable
              key={color}
              accessibilityRole="button"
              accessibilityLabel={`Select brush color ${color}`}
              onPress={() => setBrushColor(color)}
              style={[
                styles.colorDot,
                { backgroundColor: color },
                brushColor === color && styles.colorDotActive,
              ]}
            />
          ))}
        </View>

        <Pressable accessibilityRole="button" accessibilityLabel="Clear canvas" onPress={clearCanvas} style={styles.clearBtn}>
          <Text style={styles.clearText}>🧹 Clear</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    padding: 18,
    alignItems: 'center',
    borderWidth: 2.5,
    borderColor: Colors.greenLight,
    marginBottom: 24,
  },
  title: {
    fontFamily: Fonts.heading,
    fontSize: 18,
    color: Colors.textDark,
    marginBottom: 12,
  },
  canvasWrap: {
    width: CANVAS_SIZE,
    height: CANVAS_SIZE,
    borderRadius: 20,
    backgroundColor: '#FFFBEB',
    borderWidth: 3,
    borderStyle: 'dashed',
    borderColor: Colors.green,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  guideLayer: {
    position: 'absolute',
    inset: 0,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
  },
  guideLine: {
    position: 'absolute',
    left: 16,
    right: 16,
    height: 1.5,
    backgroundColor: 'rgba(148,163,184,0.35)',
  },
  guideLineDashed: {
    borderBottomWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(148,163,184,0.5)',
    backgroundColor: 'transparent',
  },
  ghostLetter: {
    fontSize: 150,
    color: 'rgba(30,27,75,0.12)',
    fontWeight: 'bold',
    userSelect: 'none' as any,
  },
  progressTrack: {
    width: CANVAS_SIZE,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#E5E7EB',
    overflow: 'hidden',
    marginTop: 14,
  },
  progressFill: {
    height: '100%',
    borderRadius: 5,
  },
  statusText: {
    fontFamily: Fonts.bodySemi,
    fontSize: 13,
    color: Colors.textMid,
    marginTop: 8,
    marginBottom: 12,
  },
  toolbar: {
    width: CANVAS_SIZE,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  colorRow: {
    flexDirection: 'row',
    gap: 8,
  },
  colorDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorDotActive: {
    borderColor: Colors.textDark,
    transform: [{ scale: 1.15 }],
  },
  clearBtn: {
    backgroundColor: '#F3F4F6',
    borderRadius: Radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
  },
  clearText: {
    fontFamily: Fonts.body,
    fontSize: 13,
    color: Colors.textDark,
  },
  nativeCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFBEB',
    borderRadius: Radius.lg,
    padding: 20,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: Colors.yellow,
    marginBottom: 24,
  },
  nativeLetter: { fontSize: 96, color: Colors.textDark, marginBottom: 8 },
  nativeHint: { fontFamily: Fonts.bodyReg, fontSize: 14, color: Colors.textMid, textAlign: 'center' },
});
