/**
 * ConfettiBurst — particle FX overlay for UR pulls and Foil forges.
 * Renders N particles that fly outward from center, rotate, and fade.
 * Unmounts itself after the animation completes.
 */
import { useEffect } from 'react';
import { StyleSheet, Dimensions } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withDelay,
  runOnJS,
} from 'react-native-reanimated';

const { width: W, height: H } = Dimensions.get('window');

const CONFETTI_COLORS = [
  '#f5c542', '#ef4444', '#3b82f6', '#8b5cf6', '#34d399',
  '#f59e0b', '#ec4899', '#06b6d4',
];

const PARTICLE_COUNT = 36;

interface Particle {
  id: number;
  x: number;
  y: number;
  color: string;
  angle: number;   // radians
  speed: number;
  size: number;
  delay: number;
}

function generateParticles(): Particle[] {
  return Array.from({ length: PARTICLE_COUNT }, (_, i) => {
    const angle = (i / PARTICLE_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
    return {
      id: i,
      x: W / 2,
      y: H / 2,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length]!,
      angle,
      speed: 200 + Math.random() * 300,
      size: 6 + Math.random() * 8,
      delay: Math.random() * 100,
    };
  });
}

const PARTICLES = generateParticles();

function Piece({ p, onDone }: { p: Particle; onDone?: () => void }) {
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const opacity = useSharedValue(1);
  const rotate = useSharedValue(0);

  useEffect(() => {
    const dx = Math.cos(p.angle) * p.speed;
    const dy = Math.sin(p.angle) * p.speed - 150; // slight upward bias
    const duration = 900 + p.delay;

    tx.value = withDelay(p.delay, withTiming(dx, { duration }));
    ty.value = withDelay(p.delay, withTiming(dy + 150, { duration })); // gravity settle
    rotate.value = withDelay(p.delay, withTiming(360 * (Math.random() > 0.5 ? 1 : -1), { duration }));
    opacity.value = withDelay(
      p.delay + duration * 0.5,
      withTiming(0, { duration: duration * 0.5 }, (finished) => {
        if (finished && onDone) runOnJS(onDone)();
      }),
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: p.x + tx.value - p.size / 2 },
      { translateY: p.y + ty.value - p.size / 2 },
      { rotate: `${rotate.value}deg` },
    ],
    opacity: opacity.value,
    backgroundColor: p.color,
    width: p.size,
    height: p.size * 0.5,
    borderRadius: 2,
    position: 'absolute',
    top: -H / 2,
    left: -W / 2,
  }));

  return <Animated.View style={style} />;
}

interface Props {
  onDone?: () => void;
}

export default function ConfettiBurst({ onDone }: Props) {
  return (
    <Animated.View style={StyleSheet.absoluteFill} pointerEvents="none">
      {PARTICLES.map((p, i) => (
        <Piece
          key={p.id}
          p={p}
          onDone={i === PARTICLES.length - 1 ? onDone : undefined}
        />
      ))}
    </Animated.View>
  );
}
