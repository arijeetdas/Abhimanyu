import { MessageSquareText, SendHorizontal, X } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chip } from '@/components/ui/choice';
import { EvidenceTag } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { FontFamily, Radius, Type } from '@/constants/theme';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/hooks/use-theme';
import { answer, greeting, QUICK_PROMPTS, type Reply } from '@/lib/sample/assistant';
import type { Company } from '@/lib/sample/companies';
import { useAuth } from '@/providers/auth-provider';

type Message = { role: 'user' | 'assistant'; text: string; sources?: string[] };

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as ViewStyle) : null;

export function AskSheet({ visible, company, onClose }: { visible: boolean; company: Company | null; onClose: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useLayout();
  const { profile } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);

  // Fresh conversation each time the panel opens, about the company it was opened for.
  useEffect(() => {
    if (!visible) return;
    const g: Reply = greeting(company, profile);
    const id = setTimeout(() => setMessages([{ role: 'assistant', text: g.text, sources: g.sources }]), 0);
    return () => clearTimeout(id);
  }, [visible, company, profile]);

  const send = (text: string) => {
    const q = text.trim();
    if (!q || thinking) return;
    setMessages((m) => [...m, { role: 'user', text: q }]);
    setInput('');
    setThinking(true);
    setTimeout(() => {
      const r = answer(q, company, profile);
      setMessages((m) => [...m, { role: 'assistant', text: r.text, sources: r.sources }]);
      setThinking(false);
      requestAnimationFrame(() => scroller.current?.scrollToEnd({ animated: true }));
    }, 350);
  };

  const panel = (
    <View
      style={[
        styles.panel,
        { backgroundColor: t.backgroundElement, borderColor: t.border, paddingTop: isDesktop ? 0 : insets.top, paddingBottom: isDesktop ? 0 : insets.bottom },
        isDesktop ? styles.panelDesktop : styles.panelMobile,
      ]}>
      <View style={[styles.header, { borderColor: t.border }]}>
        <MessageSquareText size={18} strokeWidth={1.5} color={t.textSecondary} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="body" weight="medium">
            Ask Abhimanyu
          </Text>
          <Text variant="meta" tone="textMuted" numberOfLines={1}>
            {company ? `About ${company.name}` : 'About your feed'}
          </Text>
        </View>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} style={[styles.iconBtn, pointer]}>
          <X size={18} strokeWidth={1.5} color={t.textSecondary} />
        </Pressable>
      </View>

      <ScrollView ref={scroller} style={{ flex: 1 }} contentContainerStyle={styles.messages} onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })}>
        <Text variant="meta" tone="textMuted">
          Preview: answers are built from sample data until the AI agents are connected. Nothing here is investment advice.
        </Text>
        {messages.map((m, i) =>
          m.role === 'user' ? (
            <View key={i} style={[styles.bubbleUser, { backgroundColor: t.backgroundSelected, borderColor: t.borderStrong }]}>
              <Text variant="small">{m.text}</Text>
            </View>
          ) : (
            <View key={i} style={styles.bubbleAssistant}>
              <Text variant="small" style={{ lineHeight: 21 }}>
                {m.text}
              </Text>
              {m.sources?.length ? (
                <View style={styles.sources}>
                  {[...new Set(m.sources)].map((s) => (
                    <EvidenceTag key={s}>{s}</EvidenceTag>
                  ))}
                </View>
              ) : null}
            </View>
          ),
        )}
        {thinking && (
          <Text variant="caption" tone="textMuted">
            Checking the evidence…
          </Text>
        )}
      </ScrollView>

      <View style={[styles.footer, { borderColor: t.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.prompts}>
          {QUICK_PROMPTS.map((p) => (
            <Chip key={p} label={p} selected={false} onPress={() => send(p)} />
          ))}
        </ScrollView>
        <View style={[styles.inputRow, { backgroundColor: t.backgroundSelected, borderColor: t.borderStrong }]}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder={company ? `Ask about ${company.ticker}` : 'Ask about a company or a flag'}
            placeholderTextColor={t.textMuted}
            onSubmitEditing={() => send(input)}
            returnKeyType="send"
            accessibilityLabel="Your question"
            style={[styles.input, { color: t.text, fontFamily: FontFamily.sans }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as unknown as TextStyle)]}
          />
          <Pressable
            onPress={() => send(input)}
            disabled={!input.trim() || thinking}
            accessibilityRole="button"
            accessibilityLabel="Send"
            style={[styles.send, { backgroundColor: input.trim() ? t.accent : t.surfaceHover }, pointer]}>
            <SendHorizontal size={16} strokeWidth={1.75} color={input.trim() ? t.onAccent : t.textMuted} />
          </Pressable>
        </View>
      </View>
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType={isDesktop ? 'fade' : 'slide'} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.backdrop, isDesktop && { backgroundColor: 'rgba(8, 11, 16, 0.6)' }]}>
        {isDesktop && <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close panel" />}
        {panel}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end' },
  panel: {},
  panelDesktop: { width: 440, flexShrink: 0, borderLeftWidth: 1, height: '100%' },
  panelMobile: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, height: 64, borderBottomWidth: 1 },
  iconBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.md },
  messages: { padding: 20, gap: 16 },
  bubbleUser: { alignSelf: 'flex-end', maxWidth: '85%', borderWidth: 1, borderRadius: Radius.lg, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleAssistant: { alignSelf: 'flex-start', maxWidth: '92%', gap: 8 },
  sources: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  footer: { borderTopWidth: 1, padding: 16, gap: 12 },
  prompts: { gap: 8 },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.md, paddingLeft: 14, paddingRight: 6, minHeight: 48 },
  input: { flex: 1, paddingVertical: 10, ...Type.body },
  send: { width: 36, height: 36, borderRadius: Radius.sm + 2, alignItems: 'center', justifyContent: 'center' },
});
