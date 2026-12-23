import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Coordinates } from '@repo/shared';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useWeather } from '@/hooks/use-weather';
import {
  weatherIcon,
  type CurrentWeather,
  type WeatherIconName,
  type WeatherReport,
  type WeatherTarget,
} from '@/services/weather';

const DAY_NAMES = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const REFRESH_MINUTES = 5;

function isNight(date: Date) {
  const hour = date.getHours();
  return hour < 7 || hour >= 19;
}

function formatTime(date: Date) {
  return date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
}

function formatDay(date: Date) {
  return date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
}

/** Yükleniyor / hata durumları; ikisi de veri yokken gösterilir. */
function WeatherStatus({ error }: { error: string }) {
  const theme = useTheme();
  return (
    <Card style={styles.row}>
      {error ? (
        <Ionicons name="cloud-offline-outline" size={20} color={theme.textSecondary} />
      ) : (
        <ActivityIndicator color={theme.primary} />
      )}
      <ThemedText type="small" themeColor="textSecondary">
        {error || 'Hava durumu yükleniyor...'}
      </ThemedText>
    </Card>
  );
}

/** Büyük simge + sıcaklık + durum; altında küçük bir açıklama satırı. */
function WeatherHero({ icon, temperature, label, detail }: {
  icon: WeatherIconName;
  temperature: string;
  label: string;
  detail: string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <View style={[styles.iconBubble, { backgroundColor: theme.primarySoft }]}>
        <Ionicons name={icon} size={34} color={theme.primary} />
      </View>
      <View style={styles.main}>
        <View style={styles.tempLine}>
          <ThemedText type="title">{temperature}</ThemedText>
          <ThemedText type="defaultSemiBold">{label}</ThemedText>
        </View>
        {detail ? (
          <ThemedText type="caption" themeColor="textSecondary">
            {detail}
          </ThemedText>
        ) : null}
      </View>
    </View>
  );
}

function CurrentHero({ current }: { current: CurrentWeather }) {
  return (
    <WeatherHero
      icon={weatherIcon(current.code, isNight(current.observedAt))}
      temperature={`${Math.round(current.temperature)}°`}
      label={current.label}
      detail={[
        current.feelsLike !== null ? `Hissedilen ${Math.round(current.feelsLike)}°` : null,
        current.humidity !== null ? `Nem %${Math.round(current.humidity)}` : null,
        current.windSpeed !== null ? `Rüzgar ${Math.round(current.windSpeed)} km/sa` : null,
      ]
        .filter(Boolean)
        .join(' · ')}
    />
  );
}

/** Kaynak, istasyon, ölçüm saati ve elle yenileme. */
function WeatherFooter({ report, refreshing, onRefresh }: {
  report: WeatherReport;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const theme = useTheme();
  const time = report.current ? formatTime(report.current.observedAt) : formatTime(report.fetchedAt);
  return (
    <View style={styles.footer}>
      <ThemedText type="caption" themeColor="textSecondary" style={styles.main}>
        Kaynak: {report.source ?? 'Meteoroloji Genel Müdürlüğü'} · {report.place} · {time} ölçümü · {REFRESH_MINUTES} dakikada bir
        güncellenir
      </ThemedText>
      <Pressable
        onPress={onRefresh}
        disabled={refreshing}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Hava durumunu yenile"
      >
        {refreshing ? (
          <ActivityIndicator size="small" color={theme.primary} />
        ) : (
          <Ionicons name="refresh" size={18} color={theme.primary} />
        )}
      </Pressable>
    </View>
  );
}

/**
 * Mekan sayfası: koordinata en yakın meteoroloji istasyonundan anlık hava durumu ve
 * 3 günlük tahmin. Web'de MGM'ye erişilemediği için Open-Meteo kullanılır.
 */
export function WeatherCard({ coordinates }: { coordinates: Coordinates }) {
  const theme = useTheme();
  const { available, report, error, refreshing, refresh } = useWeather(coordinates);

  if (!available) return null;
  if (!report) return <WeatherStatus error={error} />;

  const { current, forecast } = report;
  return (
    <Card style={styles.card}>
      {current ? (
        <CurrentHero current={current} />
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          İstasyonun güncel ölçümü yok.
        </ThemedText>
      )}

      {forecast.length > 0 ? (
        <View style={[styles.strip, { borderColor: theme.border }]}>
          {forecast.slice(0, 3).map((day) => (
            <View key={day.dateKey} style={styles.day}>
              <ThemedText type="caption" themeColor="textSecondary">
                {DAY_NAMES[day.date.getDay()]}
              </ThemedText>
              <Ionicons name={weatherIcon(day.code)} size={20} color={theme.accent} />
              <ThemedText type="smallBold">
                {day.max}° <ThemedText type="small" themeColor="textSecondary">{day.min}°</ThemedText>
              </ThemedText>
            </View>
          ))}
        </View>
      ) : null}

      <WeatherFooter report={report} refreshing={refreshing} onRefresh={refresh} />
    </Card>
  );
}

/** Planlama kartında hava durumu gösterilebilen bir bölge: il geneli ya da durakların ilçesi. */
export type WeatherRegion = {
  key: string;
  /** Çipte görünen kısa ad, ör. "Kadıköy". */
  label: string;
  /** Başlığın altındaki açıklama, ör. "Kadıköy · Moda Sahili, Yeldeğirmeni". */
  detail: string;
  target: WeatherTarget;
};

/**
 * Gezi planlama: planın gününün hava durumu. Plan bugüne ise istasyonun anlık ölçümü,
 * MGM'nin 5 günlük tahminine giren bir güne ise o günün tahmini gösterilir. Birden çok
 * bölge varsa (duraklar farklı ilçelerde) çiplerle aralarında geçilir. Alttaki günlere
 * dokunmak planın tarihini o güne alır. Ekran açık kaldıkça veriler yenilenir.
 */
export function TripWeatherCard({ regions, date, today, onSelectDate }: {
  /** İlki varsayılan olarak gösterilir. */
  regions: WeatherRegion[];
  /** Planın günü, 'YYYY-MM-DD'. */
  date: string;
  today: string;
  onSelectDate: (date: string) => void;
}) {
  const theme = useTheme();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  // Seçilen bölge listeden çıktıysa (durak silindi) ilk bölgeye dönülür.
  const region = regions.find((r) => r.key === selectedKey) ?? regions[0];
  const { available, report, error, refreshing, refresh } = useWeather(region?.target);

  if (!available || !region) return null;

  const regionChips =
    regions.length > 1 ? (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {regions.map((r) => (
          <Chip key={r.key} label={r.label} selected={r.key === region.key} onPress={() => setSelectedKey(r.key)} />
        ))}
      </ScrollView>
    ) : null;

  if (!report) {
    return (
      <>
        {regionChips}
        <WeatherStatus error={error} />
      </>
    );
  }

  const { current, forecast } = report;
  const isToday = date === today;
  const dayForecast = forecast.find((d) => d.dateKey === date);
  const days = [
    ...(current
      ? [{
          dateKey: today,
          label: 'Şimdi',
          icon: weatherIcon(current.code, isNight(current.observedAt)),
          top: `${Math.round(current.temperature)}°`,
          bottom: 'anlık',
        }]
      : []),
    ...forecast
      .filter((d) => d.dateKey !== today || !current)
      .map((d) => ({
        dateKey: d.dateKey,
        label: DAY_NAMES[d.date.getDay()],
        icon: weatherIcon(d.code),
        top: `${d.max}°`,
        bottom: `${d.min}°`,
      })),
  ];

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={styles.main}>
          <ThemedText type="defaultSemiBold">Planın günü hava durumu</ThemedText>
          <ThemedText type="caption" themeColor="textSecondary">
            {region.detail}
          </ThemedText>
        </View>
        {isToday && current ? (
          <View style={[styles.live, { backgroundColor: theme.highlightSoft }]}>
            <View style={[styles.liveDot, { backgroundColor: theme.highlight }]} />
            <ThemedText type="caption" style={{ color: theme.highlight }}>
              Canlı
            </ThemedText>
          </View>
        ) : null}
      </View>

      {regionChips}

      {isToday && current ? (
        <>
          <CurrentHero current={current} />
          {dayForecast ? (
            <ThemedText type="caption" themeColor="textSecondary">
              Bugün beklenen: {dayForecast.label}, en yüksek {dayForecast.max}°, en düşük {dayForecast.min}°
            </ThemedText>
          ) : null}
        </>
      ) : dayForecast ? (
        <WeatherHero
          icon={weatherIcon(dayForecast.code)}
          temperature={`${dayForecast.max}°`}
          label={dayForecast.label}
          detail={`${formatDay(dayForecast.date)} tahmini · en düşük ${dayForecast.min}°`}
        />
      ) : (
        <View style={styles.row}>
          <Ionicons name="calendar-outline" size={22} color={theme.textSecondary} />
          <ThemedText type="small" themeColor="textSecondary" style={styles.main}>
            Bu tarih için tahmin henüz yok. Meteoroloji önümüzdeki 5 günü tahmin eder; planın gününe
            5 gün kala burada görünür.
          </ThemedText>
        </View>
      )}

      {days.length > 0 ? (
        <View style={[styles.strip, { borderColor: theme.border }]}>
          {days.map((day) => {
            const selected = day.dateKey === date;
            return (
              <Pressable
                key={day.dateKey}
                onPress={() => onSelectDate(day.dateKey)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${day.label} ${day.top}, planı bu güne al`}
                style={({ pressed }) => [
                  styles.day,
                  styles.dayButton,
                  selected && { backgroundColor: theme.primarySoft },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <ThemedText type="caption" themeColor={selected ? 'primary' : 'textSecondary'}>
                  {day.label}
                </ThemedText>
                <Ionicons name={day.icon} size={20} color={selected ? theme.primary : theme.accent} />
                <ThemedText type="smallBold">{day.top}</ThemedText>
                <ThemedText type="caption" themeColor="textSecondary">
                  {day.bottom}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <WeatherFooter report={report} refreshing={refreshing} onRefresh={refresh} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  iconBubble: {
    width: 60,
    height: 60,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  main: { flex: 1, gap: Spacing.half },
  tempLine: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two, flexWrap: 'wrap' },
  strip: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  day: { alignItems: 'center', gap: Spacing.one },
  dayButton: { flex: 1, paddingVertical: Spacing.two, borderRadius: Radius.small, gap: Spacing.half },
  live: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Radius.pill,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  chips: { gap: Spacing.two },
});
