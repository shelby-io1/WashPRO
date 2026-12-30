import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Download, Upload } from 'lucide-react-native';
import { getServices } from '../../src/services/container';
import {
  exportAndShareBackupFile,
  performSafeRestore,
  pickAndValidateBackupFile,
} from '../../src/services/backup-file.service';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { SPACING } from '../../src/theme/tokens';
import type { BackupHistoryRecord } from '../../src/types/domain';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingState,
} from '../../src/components/ui';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

export default function BackupScreen() {
  const { colors } = useTheme();
  const hydrateSettings = useAppStore((s) => s.hydrateSettings);
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  const [history, setHistory] = useState<BackupHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string;
    rawJson: string;
    createdAt: string;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setHistory(await getServices().backupService.listBackupHistory());
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleExport = async () => {
    try {
      setBusy(true);
      setError(null);
      setFeedback(null);
      const res = await exportAndShareBackupFile();
      setFeedback(`Verified backup exported: ${res.fileName} (${Math.round(res.sizeBytes / 1024)} KB).`);
      await hydrateSettings();
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePickRestore = async () => {
    try {
      setBusy(true);
      setError(null);
      setFeedback(null);
      const picked = await pickAndValidateBackupFile();
      if (picked) {
        setPendingRestore(picked);
      }
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    try {
      setBusy(true);
      setError(null);
      await performSafeRestore(pendingRestore.rawJson, pendingRestore.fileName);
      setPendingRestore(null);
      await hydrateSettings();
      triggerRefresh();
      await load();
      setFeedback('Database restored atomically and verified cleanly.');
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState message="Loading backup history..." />;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
    >
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {feedback ? (
        <Card style={{ backgroundColor: colors.successSoft, borderColor: colors.success }}>
          <Text style={{ color: colors.success, fontWeight: '600', fontSize: 13 }}>{feedback}</Text>
        </Card>
      ) : null}

      <Card style={{ gap: 10 }}>
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          Local-Only Data Protection
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
          All WashPRO records are stored offline on this device. If the phone is lost or damaged,
          data cannot be recovered unless you export regular backups to Google Drive, a computer, or
          external storage.
        </Text>
        <Button
          title="Export Verified Backup"
          onPress={handleExport}
          loading={busy}
          icon={<Download color="#FFF" size={18} />}
        />
        <Button
          title="Restore from Backup File"
          variant="secondary"
          onPress={handlePickRestore}
          loading={busy}
          icon={<Upload color={colors.primaryBlue} size={18} />}
        />
      </Card>

      <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
        Backup & Restore History ({history.length})
      </Text>
      {history.length === 0 ? (
        <EmptyState
          title="No backups yet"
          description="Tap Export Verified Backup above to save your first checksum-verified backup."
        />
      ) : (
        history.map((h) => (
          <Card key={h.id} style={{ gap: 4 }}>
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.textPrimary, fontWeight: '700', flex: 1 }} numberOfLines={1}>
                {h.fileName}
              </Text>
              <Badge
                label={h.status.toUpperCase()}
                tone={h.status === 'failed' ? 'danger' : 'success'}
              />
            </View>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              {h.direction.toUpperCase()} · {h.createdAt.slice(0, 16).replace('T', ' ')}
              {h.fileSizeBytes ? ` · ${Math.max(1, Math.round(h.fileSizeBytes / 1024))} KB` : ''}
            </Text>
          </Card>
        ))
      )}

      <ConfirmDialog
        visible={Boolean(pendingRestore)}
        title="Replace Current Data with Backup?"
        message={
          pendingRestore
            ? `Backup "${pendingRestore.fileName}" (created ${pendingRestore.createdAt.slice(
                0,
                16
              )}) passed checksum and schema validation. A local safety backup of your current data will be saved before restoring atomically.`
            : ''
        }
        confirmLabel="Restore Now"
        destructive
        onConfirm={handleConfirmRestore}
        onCancel={() => setPendingRestore(null)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
});
