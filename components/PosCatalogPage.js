import React, { useCallback, useRef } from 'react';
import { FlatList, SectionList, StyleSheet, Text, View } from 'react-native';

// Every page owns its vertical list. Restoring an offscreen page never resizes
// the viewport or scrolls its neighbors.
export default React.memo(function PosCatalogPage({ pageKey, width, products, sections, title, renderCard, onScroll, readOffset, contentStyle, emptyText }) {
  const listRef = useRef(null);
  const restored = useRef(false);
  const restore = useCallback(() => {
    if (restored.current || !listRef.current) return;
    restored.current = true;
    const y = readOffset(pageKey);
    if (y > 0) listRef.current.getScrollResponder()?.scrollTo({ y, animated: false });
  }, [pageKey, readOffset]);
  const common = {
    ref: listRef,
    onLayout: restore,
    onScroll,
    scrollEventThrottle: 16,
    style: styles.list,
    contentContainerStyle: contentStyle,
    showsVerticalScrollIndicator: false,
    directionalLockEnabled: true,
    nestedScrollEnabled: true,
    keyboardShouldPersistTaps: 'handled',
    keyboardDismissMode: 'on-drag',
    initialNumToRender: sections ? 4 : 8,
    maxToRenderPerBatch: sections ? 4 : 8,
    windowSize: 5,
    removeClippedSubviews: false,
  };
  return <View style={[styles.list, { width }]}>
    {sections ? <SectionList {...common}
      sections={sections}
      stickySectionHeadersEnabled={false}
      keyExtractor={row => row.map(product => product.id).join(':')}
      renderSectionHeader={({ section }) => <Text accessibilityRole="header" style={[styles.section, section.key !== sections[0]?.key && styles.nextSection]}>{section.name} <Text style={styles.sectionCount}>{section.count} {section.count === 1 ? 'producto' : 'productos'}</Text></Text>}
      renderItem={({ item: pair }) => <View style={styles.row}>
        {pair.map(product => <View key={product.id} style={styles.cell}>{renderCard({ item: product })}</View>)}
        {pair.length === 1 && <View style={styles.cell} />}
      </View>}
      ListEmptyComponent={<Text style={styles.empty}>Sin productos disponibles.</Text>}
    /> : <FlatList {...common}
      data={products}
      numColumns={2}
      keyExtractor={product => product.id}
      columnWrapperStyle={styles.row}
      ListHeaderComponent={<Text accessibilityRole="header" style={styles.section}>{title} <Text style={styles.sectionCount}>{products.length} {products.length === 1 ? 'producto' : 'productos'}</Text></Text>}
      renderItem={renderCard}
      ListEmptyComponent={<Text style={[styles.empty, emptyText && styles.emptySearch]}>{emptyText || 'Sin productos para esta selección.'}</Text>}
    />}
  </View>;
});
const styles = StyleSheet.create({
  list: { flex: 1 }, row: { flexDirection: 'row', gap: 10 }, cell: { flex: 1 },
  section: { fontSize: 18, lineHeight: 24, fontWeight: '600', color: '#000', marginTop: 8, marginBottom: 16, paddingHorizontal: 4 },
  sectionCount: { fontSize: 16, fontWeight: '500', color: '#111' },
  nextSection: { marginTop: 24 },
  empty: { color: '#8E8E93', fontSize: 13, textAlign: 'center', marginTop: 24 },
  emptySearch: { fontSize: 15, lineHeight: 21, color: '#6E6E73', marginTop: 48, paddingHorizontal: 24 },
});
