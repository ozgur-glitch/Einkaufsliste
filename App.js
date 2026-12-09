import React, { useState, useRef, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  FlatList,
  Modal,
  Switch,
  ScrollView,
  SafeAreaView,
  Platform,
  Alert,
  KeyboardAvoidingView,
  Linking,
  StatusBar,
  Share,
  Animated,
  Image,
  Dimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';

const STORAGE_ITEMS_KEY = '@einkaufsliste_items_v10';
const STORAGE_HISTORY_KEY = '@einkaufsliste_history_v4';
const STORAGE_THEME_KEY = '@einkaufsliste_theme_v10';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
// Panorama-Banner ca. 3:1 (deutlich flacher als 16:9)
const BANNER_HEIGHT = Math.round(SCREEN_WIDTH / 3);

const LIGHT_THEME = {
  mode: 'light',
  bg: '#F2F6F4',
  card: '#FFFFFF',
  text: '#0F172A',
  textSecondary: '#52606D',
  primary: '#0F766E',
  primaryLight: '#CCFBF1',
  border: '#D9E4DF',
  danger: '#DC2626',
  inputBg: '#F8FAFC',
  pillTrack: '#E3ECE8',
  modalBg: '#ECFDF5',
  modalCard: '#FFFFFF',
  modalOverlay: 'rgba(15, 23, 42, 0.5)',
};

const DARK_THEME = {
  mode: 'dark',
  bg: '#0B1315',
  card: '#132226',
  text: '#F0FDFA',
  textSecondary: '#94A3B8',
  primary: '#2DD4BF',
  primaryLight: '#113B38',
  border: '#1F3A3E',
  danger: '#F87171',
  inputBg: '#0E1A1D',
  pillTrack: '#091113',
  modalBg: '#0D1C1F',
  modalCard: '#15292E',
  modalOverlay: 'rgba(0, 0, 0, 0.75)',
};

const sortByOrder = (list) => {
  return [...list].sort((a, b) => {
    const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
    const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) return orderA - orderB;
    return String(a.id).localeCompare(String(b.id));
  });
};

const normalizeUniqueOrders = (list) => {
  return sortByOrder(list).map((item, idx) => ({
    ...item,
    sortOrder: idx + 1,
  }));
};

const assignUniqueSortOrder = (list, targetId, desiredOrder) => {
  const normalized = normalizeUniqueOrders(list);
  const movedItem = normalized.find((item) => item.id === targetId);
  if (!movedItem) return normalized;

  const remaining = normalized.filter((item) => item.id !== targetId);
  const clampedOrder = Math.max(1, Math.min(desiredOrder, remaining.length + 1));

  const shiftedRemaining = remaining.map((item) => {
    if (item.sortOrder >= clampedOrder) {
      return { ...item, sortOrder: item.sortOrder + 1 };
    }
    return item;
  });

  const updatedMoved = { ...movedItem, sortOrder: clampedOrder };
  return normalizeUniqueOrders([...shiftedRemaining, updatedMoved]);
};

const OrderNumberInput = React.memo(function OrderNumberInput({
  itemId,
  fallbackOrder,
  draftValue,
  theme,
  onDraftChange,
  onCommit,
}) {
  const inputRef = useRef(null);
  const [isFocused, setIsFocused] = useState(false);

  const displayValue = isFocused
    ? (draftValue !== undefined ? draftValue : '')
    : String(fallbackOrder);

  return (
    <TextInput
      ref={inputRef}
      style={[
        styles.orderInput,
        {
          backgroundColor: theme.inputBg,
          borderColor: isFocused ? theme.primary : theme.border,
          color: theme.primary,
        },
      ]}
      value={displayValue}
      onFocus={() => {
        setIsFocused(true);
        onDraftChange(itemId, '');
      }}
      onChangeText={(val) => {
        const digitsOnly = val.replace(/[^0-9]/g, '');
        onDraftChange(itemId, digitsOnly);
      }}
      onBlur={() => {
        setIsFocused(false);
        onCommit(itemId, fallbackOrder);
      }}
      onSubmitEditing={() => {
        setIsFocused(false);
        onCommit(itemId, fallbackOrder);
      }}
      keyboardType="number-pad"
      maxLength={3}
      returnKeyType="done"
      blurOnSubmit={true}
    />
  );
});

const ShoppingItemCard = React.memo(function ShoppingItemCard({
  item,
  index,
  draftOrder,
  theme,
  onOrderDraftChange,
  onOrderCommit,
  onToggleComplete,
  onUpdateQuantity,
  onOpenQtyModal,
  onOpenEditModal,
  onConfirmDelete,
}) {
  const fallbackOrder = typeof item.sortOrder === 'number' ? item.sortOrder : index + 1;

  return (
    <View
      style={[
        styles.itemCard,
        {
          backgroundColor: theme.card,
          borderColor: theme.border,
          opacity: item.completed ? 0.65 : 1,
        },
      ]}
    >
      <View style={styles.itemTopRow}>
        <OrderNumberInput
          itemId={item.id}
          fallbackOrder={fallbackOrder}
          draftValue={draftOrder}
          theme={theme}
          onDraftChange={onOrderDraftChange}
          onCommit={onOrderCommit}
        />

        <TouchableOpacity
          style={styles.checkboxTouch}
          onPress={() => onToggleComplete(item.id)}
          activeOpacity={0.7}
        >
          <Ionicons
            name={item.completed ? 'checkbox' : 'square-outline'}
            size={24}
            color={item.completed ? theme.primary : theme.textSecondary}
          />
        </TouchableOpacity>

        <View style={styles.itemTextContainer}>
          <Text
            style={[
              styles.itemName,
              {
                color: theme.text,
                textDecorationLine: item.completed ? 'line-through' : 'none',
              },
            ]}
          >
            {item.name}
          </Text>
          {item.note ? (
            <Text style={[styles.itemNote, { color: theme.textSecondary }]}>
              {item.note}
            </Text>
          ) : null}
        </View>

        <View style={styles.topActionsRight}>
          <TouchableOpacity
            onPress={() => onOpenEditModal(item)}
            style={styles.editBtn}
          >
            <Ionicons name="pencil-outline" size={18} color={theme.primary} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => onConfirmDelete(item.id, item.name)}
            style={styles.deleteBtn}
          >
            <Ionicons name="trash-outline" size={20} color={theme.danger} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={[styles.itemControlsBar, { borderTopColor: theme.border }]}>
        <Text style={[styles.controlsLabel, { color: theme.textSecondary }]}>
          Menge
        </Text>

        <View style={[styles.qtyBox, { backgroundColor: theme.inputBg, borderColor: theme.border }]}>
          <TouchableOpacity
            onPress={() => onUpdateQuantity(item.id, -1)}
            style={styles.qtyBtn}
          >
            <Ionicons name="remove" size={16} color={theme.text} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => onOpenQtyModal(item.id, item.quantity)}
            style={styles.qtyTextTouch}
          >
            <Text style={[styles.qtyText, { color: theme.text }]}>{item.quantity}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => onUpdateQuantity(item.id, 1)}
            style={styles.qtyBtn}
          >
            <Ionicons name="add" size={16} color={theme.text} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
});

export default function App() {
  const [items, setItems] = useState([]);
  const [history, setHistory] = useState([]);
  const [inputText, setInputText] = useState('');
  const [noteText, setNoteText] = useState('');
  const [filter, setFilter] = useState('offen');
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [orderDrafts, setOrderDrafts] = useState({});

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [settingsTab, setSettingsTab] = useState('settings');
  const [tabContainerWidth, setTabContainerWidth] = useState(0);
  const tabAnim = useRef(new Animated.Value(0)).current;

  const [isLoaded, setIsLoaded] = useState(false);

  const [qtyModalVisible, setQtyModalVisible] = useState(false);
  const [activeItemId, setActiveItemId] = useState(null);
  const [customQtyText, setCustomQtyText] = useState('');

  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editingItemId, setEditingItemId] = useState(null);
  const [editNameText, setEditNameText] = useState('');
  const [editNoteText, setEditNoteText] = useState('');
  const [editQtyText, setEditQtyText] = useState('');

  const noteInputRef = useRef(null);

  const theme = isDarkMode ? DARK_THEME : LIGHT_THEME;

  const getProgressColor = (percent) => {
    if (percent >= 100) {
      return isDarkMode ? '#34D399' : '#10B981';
    }
    if (percent >= 50) {
      return isDarkMode ? '#FBBF24' : '#D97706';
    }
    return isDarkMode ? '#F87171' : '#EF4444';
  };

  const formatPercentLabel = (percent) => {
    if (percent >= 100) return '100%';
    return `${percent.toFixed(2).replace('.', ',')}%`;
  };

  const switchSettingsTab = (tabName) => {
    setSettingsTab(tabName);
    Animated.spring(tabAnim, {
      toValue: tabName === 'settings' ? 0 : 1,
      useNativeDriver: true,
      bounciness: 6,
      speed: 14,
    }).start();
  };

  React.useEffect(() => {
    const loadAppData = async () => {
      try {
        const savedItems = await AsyncStorage.getItem(STORAGE_ITEMS_KEY);
        const savedHistory = await AsyncStorage.getItem(STORAGE_HISTORY_KEY);
        const savedTheme = await AsyncStorage.getItem(STORAGE_THEME_KEY);

        if (savedItems !== null) {
          const parsed = JSON.parse(savedItems);
          setItems(normalizeUniqueOrders(parsed));
        }
        if (savedHistory !== null) {
          setHistory(JSON.parse(savedHistory));
        } else if (savedItems !== null) {
          const initialHistory = Array.from(new Set(JSON.parse(savedItems).map(i => i.name)));
          setHistory(initialHistory);
        }
        if (savedTheme !== null) {
          setIsDarkMode(JSON.parse(savedTheme));
        }
      } catch (error) {
        console.error('Fehler beim Laden der Daten:', error);
      } finally {
        setIsLoaded(true);
      }
    };
    loadAppData();
  }, []);

  React.useEffect(() => {
    if (!isLoaded) return;
    const saveItems = async () => {
      try {
        await AsyncStorage.setItem(STORAGE_ITEMS_KEY, JSON.stringify(items));
      } catch (error) {
        console.error('Fehler beim Speichern der Liste:', error);
      }
    };
    saveItems();
  }, [items, isLoaded]);

  React.useEffect(() => {
    if (!isLoaded) return;
    const saveHistory = async () => {
      try {
        await AsyncStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(history));
      } catch (error) {
        console.error('Fehler beim Speichern des Verlaufs:', error);
      }
    };
    saveHistory();
  }, [history, isLoaded]);

  const toggleTheme = async (value) => {
    setIsDarkMode(value);
    try {
      await AsyncStorage.setItem(STORAGE_THEME_KEY, JSON.stringify(value));
    } catch (error) {
      console.error('Fehler beim Speichern des Themes:', error);
    }
  };

  const addItem = (nameToAdd) => {
    const text = (nameToAdd || inputText).trim();
    if (!text) return;

    const trimmedNote = noteText.trim();

    const existingIndex = items.findIndex(
      (item) => item.name.toLowerCase() === text.toLowerCase() && !item.completed
    );

    if (existingIndex !== -1) {
      const updated = [...items];
      const currentItem = updated[existingIndex];

      let newQty = 1;
      if (typeof currentItem.quantity === 'number') {
        newQty = currentItem.quantity + 1;
      } else {
        const parsed = parseInt(currentItem.quantity, 10);
        newQty = !isNaN(parsed) ? parsed + 1 : 2;
      }

      updated[existingIndex] = {
        ...currentItem,
        quantity: newQty,
        note: trimmedNote ? trimmedNote : currentItem.note,
      };

      setItems(normalizeUniqueOrders(updated));
    } else {
      const newItem = {
        id: Date.now().toString() + Math.random().toString(),
        name: text,
        quantity: 1,
        note: trimmedNote,
        completed: false,
        sortOrder: items.length + 1,
        createdAt: new Date().toISOString(),
      };
      setItems(normalizeUniqueOrders([...items, newItem]));
    }

    if (!history.some(h => h.toLowerCase() === text.toLowerCase())) {
      setHistory(prev => [text, ...prev]);
    }

    setInputText('');
    setNoteText('');
  };

  const openEditModal = useCallback((item) => {
    setEditingItemId(item.id);
    setEditNameText(item.name);
    setEditNoteText(item.note || '');
    setEditQtyText(String(item.quantity));
    setEditModalVisible(true);
  }, []);

  const saveEditedItem = () => {
    if (!editingItemId) return;
    const trimmedName = editNameText.trim();
    if (!trimmedName) {
      Alert.alert('Hinweis', 'Bitte gib einen Artikelnamen ein.');
      return;
    }

    const trimmedNote = editNoteText.trim();
    const trimmedQty = editQtyText.trim();

    setItems((prevItems) =>
      prevItems.map((item) => {
        if (item.id !== editingItemId) return item;

        let finalQty = item.quantity;
        if (trimmedQty !== '') {
          const asNum = Number(trimmedQty);
          finalQty = !isNaN(asNum) ? asNum : trimmedQty;
        }

        return {
          ...item,
          name: trimmedName,
          note: trimmedNote,
          quantity: finalQty,
        };
      })
    );

    if (!history.some((h) => h.toLowerCase() === trimmedName.toLowerCase())) {
      setHistory((prev) => [trimmedName, ...prev]);
    }

    setEditModalVisible(false);
    setEditingItemId(null);
    setEditNameText('');
    setEditNoteText('');
    setEditQtyText('');
  };

  const handleOrderDraftChange = useCallback((id, digitsOnly) => {
    setOrderDrafts((prev) => ({
      ...prev,
      [id]: digitsOnly,
    }));
  }, []);

  const commitOrderChange = useCallback((id, fallbackOrder) => {
    setOrderDrafts((prev) => {
      const draft = prev[id];
      const copy = { ...prev };
      delete copy[id];

      if (draft === undefined || draft === '') {
        return copy;
      }

      const parsed = parseInt(draft, 10);
      const desiredOrder = !isNaN(parsed) && parsed > 0 ? parsed : fallbackOrder;

      setItems((prevItems) => assignUniqueSortOrder(prevItems, id, desiredOrder));
      return copy;
    });
  }, []);

  const toggleComplete = useCallback((id) => {
    setItems((prevItems) =>
      normalizeUniqueOrders(
        prevItems.map((item) =>
          item.id === id ? { ...item, completed: !item.completed } : item
        )
      )
    );
  }, []);

  const updateQuantity = useCallback((id, delta) => {
    setItems((prevItems) =>
      prevItems.map((item) => {
        if (item.id === id) {
          if (typeof item.quantity === 'number') {
            const newQty = Math.max(1, item.quantity + delta);
            return { ...item, quantity: newQty };
          }
        }
        return item;
      })
    );
  }, []);

  const handleOpenQtyModal = useCallback((id, currentQty) => {
    setActiveItemId(id);
    setCustomQtyText(String(currentQty));
    setQtyModalVisible(true);
  }, []);

  const saveCustomQuantity = () => {
    if (!activeItemId) return;
    const trimmed = customQtyText.trim();
    if (!trimmed) {
      setQtyModalVisible(false);
      return;
    }

    const asNum = Number(trimmed);
    const finalQty = !isNaN(asNum) && trimmed !== '' ? asNum : trimmed;

    setItems((prevItems) =>
      prevItems.map((item) =>
        item.id === activeItemId ? { ...item, quantity: finalQty } : item
      )
    );
    setQtyModalVisible(false);
    setActiveItemId(null);
    setCustomQtyText('');
  };

  const confirmAndDeleteItem = useCallback((id, itemName) => {
    Alert.alert(
      'Artikel löschen',
      `Möchtest du "${itemName}" wirklich von der Liste löschen?`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Löschen',
          style: 'destructive',
          onPress: () => {
            setItems((prevItems) =>
              normalizeUniqueOrders(prevItems.filter((item) => item.id !== id))
            );
          },
        },
      ]
    );
  }, []);

  const clearCompleted = () => {
    const completedCount = items.filter((i) => i.completed).length;
    if (completedCount === 0) return;

    Alert.alert(
      'Erledigte entfernen',
      `Möchtest du alle ${completedCount} abgehakten Artikel löschen?`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Löschen',
          style: 'destructive',
          onPress: () => {
            setItems((prevItems) =>
              normalizeUniqueOrders(prevItems.filter((item) => !item.completed))
            );
          },
        },
      ]
    );
  };

  const clearAllItems = () => {
    if (items.length === 0) return;
    Alert.alert(
      'Gesamte Liste leeren',
      'Wirklich alle Einträge unwiderruflich löschen?',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Alles löschen',
          style: 'destructive',
          onPress: () => {
            setItems([]);
            setOrderDrafts({});
            setSettingsVisible(false);
          },
        },
      ]
    );
  };

  const shareList = async () => {
    const openItems = sortByOrder(items.filter(i => !i.completed));
    if (openItems.length === 0) {
      Alert.alert('Hinweis', 'Deine offene Einkaufsliste ist leer!');
      return;
    }

    let textToShare = '🛒 Meine Einkaufsliste:\n\n';
    openItems.forEach((i, idx) => {
      const pos = typeof i.sortOrder === 'number' ? i.sortOrder : idx + 1;
      textToShare += `${pos}. ${i.name} (${i.quantity})${i.note ? ` - ${i.note}` : ''}\n`;
    });

    try {
      await Share.share({
        message: textToShare,
      });
    } catch (error) {
      console.error('Fehler beim Teilen:', error);
    }
  };

  const matchingSuggestions = inputText.trim().length > 0
    ? history
        .filter((name) => name.toLowerCase().includes(inputText.trim().toLowerCase()) && name.toLowerCase() !== inputText.trim().toLowerCase())
        .slice(0, 4)
    : [];

  const filteredItems = sortByOrder(
    items.filter((item) => {
      if (filter === 'offen') return !item.completed;
      if (filter === 'erledigt') return item.completed;
      return true;
    })
  );

  const totalCount = items.length;
  const completedCount = items.filter((i) => i.completed).length;
  const openCount = totalCount - completedCount;

  const rawPercent = totalCount > 0 ? (completedCount / totalCount) * 100 : 0;
  const progressPercent = rawPercent >= 99.995 ? 100 : Number(rawPercent.toFixed(2));
  const progressColor = getProgressColor(progressPercent);
  const progressLabel = formatPercentLabel(progressPercent);

  const pillWidth = tabContainerWidth > 0 ? (tabContainerWidth - 8) / 2 : 0;
  const translateX = tabAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, pillWidth],
  });

  const renderItem = useCallback(
    ({ item, index }) => (
      <ShoppingItemCard
        item={item}
        index={index}
        draftOrder={orderDrafts[item.id]}
        theme={theme}
        onOrderDraftChange={handleOrderDraftChange}
        onOrderCommit={commitOrderChange}
        onToggleComplete={toggleComplete}
        onUpdateQuantity={updateQuantity}
        onOpenQtyModal={handleOpenQtyModal}
        onOpenEditModal={openEditModal}
        onConfirmDelete={confirmAndDeleteItem}
      />
    ),
    [
      orderDrafts,
      theme,
      handleOrderDraftChange,
      commitOrderChange,
      toggleComplete,
      updateQuantity,
      handleOpenQtyModal,
      openEditModal,
      confirmAndDeleteItem,
    ]
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <StatusBar
        translucent
        barStyle="light-content"
        backgroundColor="transparent"
      />

      {/* Vollbild-Banner ganz oben (inkl. Bereich hinter der Statusleiste) */}
      <View style={styles.bannerWrapper}>
        <Image
          source={require('./header.png')}
          style={styles.bannerImage}
          resizeMode="cover"
        />
      </View>

      {/* Ausgelagerte Status- & Aktionsleiste direkt unter dem Banner */}
      <View style={[styles.subHeaderBar, { backgroundColor: theme.card, borderBottomColor: theme.border }]}>
        <View
          style={[
            styles.statusBadge,
            { backgroundColor: theme.inputBg, borderColor: theme.border },
          ]}
        >
          <View style={[styles.statusDot, { backgroundColor: progressColor }]} />
          <Text
            numberOfLines={1}
            style={[styles.headerSubtitle, { color: theme.textSecondary }]}
          >
            {completedCount}/{totalCount} erledigt
          </Text>
          <Text style={[styles.dotSeparator, { color: theme.textSecondary }]}>•</Text>
          <Text
            numberOfLines={1}
            style={[styles.percentText, { color: progressColor }]}
          >
            {progressLabel}
          </Text>
        </View>

        <View style={styles.headerButtons}>
          <TouchableOpacity
            onPress={shareList}
            activeOpacity={0.75}
            style={[styles.iconButton, { backgroundColor: theme.primaryLight, borderColor: theme.border }]}
          >
            <Ionicons name="share-social" size={18} color={theme.primary} />
          </TouchableOpacity>

          {completedCount > 0 && (
            <TouchableOpacity
              onPress={clearCompleted}
              activeOpacity={0.75}
              style={[styles.iconButton, { backgroundColor: theme.inputBg, borderColor: theme.border }]}
            >
              <Ionicons name="checkmark-done" size={19} color={theme.primary} />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            onPress={() => {
              setSettingsTab('settings');
              tabAnim.setValue(0);
              setSettingsVisible(true);
            }}
            activeOpacity={0.75}
            style={[styles.iconButton, { backgroundColor: theme.inputBg, borderColor: theme.border }]}
          >
            <Ionicons name="settings-sharp" size={19} color={theme.text} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={[styles.progressBarBg, { backgroundColor: theme.border }]}>
        <View
          style={[
            styles.progressBarFill,
            { backgroundColor: progressColor, width: `${progressPercent}%` },
          ]}
        />
      </View>

      <View style={[styles.inputSection, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <View style={styles.inputRow}>
          <TextInput
            style={[
              styles.textInput,
              {
                backgroundColor: theme.inputBg,
                color: theme.text,
                borderColor: theme.border,
              },
            ]}
            placeholder="Was möchtest du einkaufen?"
            placeholderTextColor={theme.textSecondary}
            value={inputText}
            onChangeText={setInputText}
            onSubmitEditing={() => {
              if (noteInputRef.current) {
                noteInputRef.current.focus();
              }
            }}
            returnKeyType="next"
          />
          <TouchableOpacity
            style={[styles.addButton, { backgroundColor: theme.primary }]}
            onPress={() => addItem()}
            activeOpacity={0.8}
          >
            <Ionicons name="add" size={26} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <TextInput
          ref={noteInputRef}
          style={[
            styles.noteInput,
            {
              backgroundColor: theme.inputBg,
              color: theme.text,
              borderColor: theme.border,
            },
          ]}
          placeholder="Notiz oder Marke (optional, z.B. 1,5% Fett)"
          placeholderTextColor={theme.textSecondary}
          value={noteText}
          onChangeText={setNoteText}
          onSubmitEditing={() => addItem()}
          returnKeyType="done"
        />

        {matchingSuggestions.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.suggestionScroll}
          >
            {matchingSuggestions.map((sug, idx) => (
              <TouchableOpacity
                key={idx}
                onPress={() => {
                  setInputText(sug);
                  if (noteInputRef.current) {
                    noteInputRef.current.focus();
                  }
                }}
                style={[styles.suggestionChip, { backgroundColor: theme.inputBg, borderColor: theme.border }]}
              >
                <Ionicons name="search-outline" size={13} color={theme.primary} />
                <Text style={[styles.suggestionText, { color: theme.text }]}>{sug}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </View>

      <View style={styles.filterRow}>
        {[
          { key: 'offen', label: `Offen (${openCount})` },
          { key: 'erledigt', label: `Erledigt (${completedCount})` },
        ].map((tab) => {
          const isActive = filter === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              onPress={() => setFilter(tab.key)}
              style={[
                styles.filterTab,
                {
                  backgroundColor: isActive ? theme.primary : theme.card,
                  borderColor: isActive ? theme.primary : theme.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterTabText,
                  { color: isActive ? '#FFFFFF' : theme.textSecondary },
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <FlatList
          data={filteredItems}
          extraData={{ items, orderDrafts, theme }}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          removeClippedSubviews={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.listContainer}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons name="cart-outline" size={64} color={theme.textSecondary} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                Keine Artikel vorhanden
              </Text>
              <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
                Füge oben neue Produkte hinzu. Bereits verwendete Begriffe stehen dir im Verlauf zur Verfügung.
              </Text>
            </View>
          }
        />
      </KeyboardAvoidingView>

      {/* Bearbeitungs-Modal für nachträgliche Änderungen */}
      <Modal
        visible={editModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setEditModalVisible(false)}
      >
        <View style={[styles.modalOverlay, { backgroundColor: theme.modalOverlay, justifyContent: 'center' }]}>
          <View style={[styles.qtyModalContainer, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.modalTitle, { color: theme.text, marginBottom: 12 }]}>
              Eintrag bearbeiten
            </Text>

            <Text style={[styles.editFieldLabel, { color: theme.textSecondary }]}>
              Produktname
            </Text>
            <TextInput
              style={[
                styles.editInput,
                {
                  backgroundColor: theme.inputBg,
                  color: theme.text,
                  borderColor: theme.border,
                },
              ]}
              placeholder="z.B. Rasierschaum"
              placeholderTextColor={theme.textSecondary}
              value={editNameText}
              onChangeText={setEditNameText}
              autoFocus={true}
            />

            <Text style={[styles.editFieldLabel, { color: theme.textSecondary }]}>
              Notiz oder Marke (optional)
            </Text>
            <TextInput
              style={[
                styles.editInput,
                {
                  backgroundColor: theme.inputBg,
                  color: theme.text,
                  borderColor: theme.border,
                },
              ]}
              placeholder="z.B. sensitive oder 1,5% Fett"
              placeholderTextColor={theme.textSecondary}
              value={editNoteText}
              onChangeText={setEditNoteText}
            />

            <Text style={[styles.editFieldLabel, { color: theme.textSecondary }]}>
              Menge
            </Text>
            <TextInput
              style={[
                styles.editInput,
                {
                  backgroundColor: theme.inputBg,
                  color: theme.text,
                  borderColor: theme.border,
                  marginBottom: 16,
                },
              ]}
              placeholder="z.B. 1 oder 500g"
              placeholderTextColor={theme.textSecondary}
              value={editQtyText}
              onChangeText={setEditQtyText}
              onSubmitEditing={saveEditedItem}
            />

            <View style={styles.qtyModalButtons}>
              <TouchableOpacity
                style={[styles.qtyModalBtn, { borderColor: theme.border, backgroundColor: theme.inputBg }]}
                onPress={() => setEditModalVisible(false)}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: '600' }}>Abbrechen</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.qtyModalBtn, { backgroundColor: theme.primary }]}
                onPress={saveEditedItem}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Speichern</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Mengen-Modal */}
      <Modal
        visible={qtyModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setQtyModalVisible(false)}
      >
        <View style={[styles.modalOverlay, { backgroundColor: theme.modalOverlay, justifyContent: 'center' }]}>
          <View style={[styles.qtyModalContainer, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.modalTitle, { color: theme.text, marginBottom: 12 }]}>
              Menge direkt eingeben
            </Text>
            <TextInput
              style={styles.modalTextInputForced}
              placeholder="z.B. 5 oder 500g"
              placeholderTextColor="#9CA3AF"
              value={customQtyText}
              onChangeText={setCustomQtyText}
              autoFocus={true}
              keyboardType="default"
              onSubmitEditing={saveCustomQuantity}
            />
            <View style={styles.qtyModalButtons}>
              <TouchableOpacity
                style={[styles.qtyModalBtn, { borderColor: theme.border, backgroundColor: theme.inputBg }]}
                onPress={() => setQtyModalVisible(false)}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: '600' }}>Abbrechen</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.qtyModalBtn, { backgroundColor: theme.primary }]}
                onPress={saveCustomQuantity}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Speichern</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Einstellungs- & Hilfemenü mit einsteigerfreundlichem Handbuch */}
      <Modal
        visible={settingsVisible}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setSettingsVisible(false)}
      >
        <SafeAreaView style={[styles.fullModalContainer, { backgroundColor: theme.modalBg }]}>
          <View style={[styles.modernModalHeader, { backgroundColor: theme.modalCard, borderBottomColor: theme.border }]}>
            <View>
              <Text style={[styles.modernModalTitle, { color: theme.text }]}>
                Einstellungen & Hilfe
              </Text>
              <Text style={[styles.modernModalSubtitle, { color: theme.textSecondary }]}>
                App anpassen oder Anleitung nachlesen
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setSettingsVisible(false)}
              style={[styles.closeCircleBtn, { backgroundColor: theme.primaryLight, borderColor: theme.border }]}
              activeOpacity={0.7}
            >
              <Ionicons name="close" size={22} color={theme.primary} />
            </TouchableOpacity>
          </View>

          <View style={[styles.pillWrapper, { backgroundColor: theme.modalCard, borderBottomColor: theme.border }]}>
            <View
              onLayout={(e) => setTabContainerWidth(e.nativeEvent.layout.width)}
              style={[
                styles.pillTrack,
                {
                  backgroundColor: theme.pillTrack,
                  borderColor: theme.border,
                },
              ]}
            >
              {pillWidth > 0 && (
                <Animated.View
                  style={[
                    styles.animatedPillIndicator,
                    {
                      width: pillWidth,
                      backgroundColor: theme.primary,
                      shadowColor: theme.primary,
                      transform: [{ translateX }],
                    },
                  ]}
                />
              )}

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => switchSettingsTab('settings')}
                style={styles.pillTabButton}
              >
                <Ionicons
                  name={settingsTab === 'settings' ? 'settings' : 'settings-outline'}
                  size={18}
                  color={settingsTab === 'settings' ? '#FFFFFF' : theme.textSecondary}
                />
                <Text
                  style={[
                    styles.pillTabText,
                    {
                      color: settingsTab === 'settings' ? '#FFFFFF' : theme.textSecondary,
                      fontWeight: settingsTab === 'settings' ? '700' : '600',
                    },
                  ]}
                >
                  Einstellungen
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => switchSettingsTab('guide')}
                style={styles.pillTabButton}
              >
                <Ionicons
                  name={settingsTab === 'guide' ? 'book' : 'book-outline'}
                  size={18}
                  color={settingsTab === 'guide' ? '#FFFFFF' : theme.textSecondary}
                />
                <Text
                  style={[
                    styles.pillTabText,
                    {
                      color: settingsTab === 'guide' ? '#FFFFFF' : theme.textSecondary,
                      fontWeight: settingsTab === 'guide' ? '700' : '600',
                    },
                  ]}
                >
                  Handbuch
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView
            contentContainerStyle={styles.fullModalContent}
            showsVerticalScrollIndicator={true}
          >
            {settingsTab === 'settings' ? (
              <>
                <Text style={[styles.sectionHeader, { color: theme.primary, marginTop: 4 }]}>
                  DARSTELLUNG
                </Text>
                <View style={[styles.settingRow, { backgroundColor: theme.modalCard, borderColor: theme.border }]}>
                  <View style={styles.settingLabelGroup}>
                    <View style={[styles.guideBadge, { backgroundColor: theme.primaryLight }]}>
                      <Ionicons
                        name={isDarkMode ? 'moon' : 'sunny'}
                        size={20}
                        color={theme.primary}
                      />
                    </View>
                    <View style={{ marginLeft: 12 }}>
                      <Text style={[styles.settingTitle, { color: theme.text }]}>
                        Dunkelmodus (Dark Mode)
                      </Text>
                      <Text style={[styles.settingDesc, { color: theme.textSecondary }]}>
                        {isDarkMode ? 'Aktiviert' : 'Deaktiviert'}
                      </Text>
                    </View>
                  </View>
                  <Switch
                    value={isDarkMode}
                    onValueChange={toggleTheme}
                    trackColor={{ false: '#CBD5E1', true: theme.primary }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                <Text style={[styles.sectionHeader, { color: theme.primary }]}>
                  DATENVERWALTUNG
                </Text>
                <TouchableOpacity
                  style={[styles.dangerButton, { backgroundColor: theme.modalCard, borderColor: theme.danger }]}
                  onPress={clearAllItems}
                >
                  <Ionicons name="trash-outline" size={20} color={theme.danger} />
                  <Text style={[styles.dangerButtonText, { color: theme.danger }]}>
                    Komplette Einkaufsliste löschen
                  </Text>
                </TouchableOpacity>

                <Text style={[styles.sectionHeader, { color: theme.primary }]}>
                  ENTWICKLERINFORMATIONEN
                </Text>
                <View style={[styles.infoBox, { backgroundColor: theme.modalCard, borderColor: theme.border }]}>
                  <View style={styles.devRow}>
                    <Ionicons name="person-circle-outline" size={20} color={theme.primary} />
                    <Text style={[styles.devText, { color: theme.text }]}>
                      Entwickler: Özgür Cetin
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.devRow}
                    onPress={() => Linking.openURL('mailto:ozgur.cetin@web.de')}
                  >
                    <Ionicons name="mail-outline" size={20} color={theme.primary} />
                    <Text style={[styles.devText, { color: theme.primary, textDecorationLine: 'underline' }]}>
                      ozgur.cetin@web.de
                    </Text>
                  </TouchableOpacity>
                  <View style={styles.devRow}>
                    <Ionicons name="information-circle-outline" size={20} color={theme.textSecondary} />
                    <Text style={[styles.devText, { color: theme.textSecondary }]}>
                      Version 1.1.2 • Expo SDK 52
                    </Text>
                  </View>
                </View>
              </>
            ) : (
              <>
                <View style={[styles.guideCard, { backgroundColor: theme.modalCard, borderColor: theme.border }]}>
                  <View style={styles.guideHeaderRow}>
                    <View style={[styles.guideBadge, { backgroundColor: theme.primaryLight }]}>
                      <Ionicons name="add-circle-outline" size={20} color={theme.primary} />
                    </View>
                    <Text style={[styles.guideTitle, { color: theme.text }]}>
                      1. So legst du Artikel an
                    </Text>
                  </View>
                  <Text style={[styles.guideText, { color: theme.textSecondary }]}>
                    Schreibe oben in das Feld „Was möchtest du einkaufen?“ dein Produkt. Optional kannst du darunter eine Notiz oder Marke eintragen (z. B. „1,5% Fett“) und dann auf den grünen „+“-Button tippen. Wenn du ein Produkt erneut hinzufügst, das schon offen auf der Liste steht, wird die Menge automatisch um 1 erhöht. Bereits getippte Begriffe erscheinen darunter als schnelle Vorschläge.
                  </Text>
                </View>

                <View style={[styles.guideCard, { backgroundColor: theme.modalCard, borderColor: theme.border }]}>
                  <View style={styles.guideHeaderRow}>
                    <View style={[styles.guideBadge, { backgroundColor: theme.primaryLight }]}>
                      <Ionicons name="pencil-outline" size={20} color={theme.primary} />
                    </View>
                    <Text style={[styles.guideTitle, { color: theme.text }]}>
                      2. Einträge nachträglich ändern oder löschen
                    </Text>
                  </View>
                  <Text style={[styles.guideText, { color: theme.textSecondary }]}>
                    Hast du dich verschrieben oder möchtest Notiz oder Menge anpassen? Tippe rechts am Eintrag auf das Stift-Symbol, um Namen, Notiz und Menge zu bearbeiten. In der Mengenleiste darunter veränderst du Zahlen direkt mit „+“ und „–“, oder du tippst auf die Zahl für eine freie Eingabe (z. B. „500g“). Über das rote Papierkorb-Symbol löschst du einzelne Einträge.
                  </Text>
                </View>

                <View style={[styles.guideCard, { backgroundColor: theme.modalCard, borderColor: theme.border }]}>
                  <View style={styles.guideHeaderRow}>
                    <View style={[styles.guideBadge, { backgroundColor: theme.primaryLight }]}>
                      <Ionicons name="list-outline" size={20} color={theme.primary} />
                    </View>
                    <Text style={[styles.guideTitle, { color: theme.text }]}>
                      3. Reihenfolge mit Zahlen steuern
                    </Text>
                  </View>
                  <Text style={[styles.guideText, { color: theme.textSecondary }]}>
                    Ganz links an jedem Eintrag steht seine Reihenfolge-Nummer (1, 2, 3 …). Tippe in dieses Feld – der bisherige Wert wird automatisch geleert –, gib deine Wunschzahl ein und bestätige. Damit keine Nummer doppelt vorkommt, rücken betroffene Einträge automatisch nach.
                  </Text>
                </View>

                <View style={[styles.guideCard, { backgroundColor: theme.modalCard, borderColor: theme.border }]}>
                  <View style={styles.guideHeaderRow}>
                    <View style={[styles.guideBadge, { backgroundColor: theme.primaryLight }]}>
                      <Ionicons name="checkmark-circle-outline" size={20} color={theme.primary} />
                    </View>
                    <Text style={[styles.guideTitle, { color: theme.text }]}>
                      4. Abhaken, Fortschritt & Filter
                    </Text>
                  </View>
                  <Text style={[styles.guideText, { color: theme.textSecondary }]}>
                    Tippe auf das Kästchen links neben dem Namen, um einen Artikel als erledigt abzuhaken. Oben siehst du deinen Fortschritt in Prozent (unter 50 % rot, ab 50 % gelb, bei 100 % grün). Mit den Tabs „Offen“ und „Erledigt“ wechselst du zwischen beiden Ansichten; über das Doppelhäkchen oben rechts räumst du erledigte Artikel auf.
                  </Text>
                </View>

                <View style={[styles.guideCard, { backgroundColor: theme.modalCard, borderColor: theme.border }]}>
                  <View style={styles.guideHeaderRow}>
                    <View style={[styles.guideBadge, { backgroundColor: theme.primaryLight }]}>
                      <Ionicons name="share-social-outline" size={20} color={theme.primary} />
                    </View>
                    <Text style={[styles.guideTitle, { color: theme.text }]}>
                      5. Liste teilen, Design & Speichern
                    </Text>
                  </View>
                  <Text style={[styles.guideText, { color: theme.textSecondary }]}>
                    Mit dem Teilen-Symbol oben rechts verschickst du deine offenen Artikel als fertige Liste z. B. per Messenger oder E-Mail. In den Einstellungen kannst du zwischen hellem Design und Dunkelmodus wechseln. Alles wird automatisch auf deinem Gerät gespeichert.
                  </Text>
                </View>
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  bannerWrapper: {
    width: '100%',
    height: BANNER_HEIGHT,
    backgroundColor: '#134E3A',
    overflow: 'hidden',
  },
  bannerImage: {
    width: '100%',
    height: '100%',
  },
  subHeaderBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    gap: 5,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  headerSubtitle: {
    fontSize: 12,
    fontWeight: '600',
  },
  dotSeparator: {
    fontSize: 11,
    fontWeight: '700',
  },
  percentText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  headerButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 6,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  progressBarBg: {
    height: 4,
    width: '100%',
  },
  progressBarFill: {
    height: '100%',
  },
  inputSection: {
    margin: 16,
    marginBottom: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 10,
  },
  textInput: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  modalTextInputForced: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
    color: '#111827',
    paddingHorizontal: 14,
    fontSize: 18,
    marginBottom: 16,
  },
  editFieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  editInput: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 15,
    marginBottom: 12,
  },
  noteInput: {
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
    marginTop: 10,
  },
  addButton: {
    width: 48,
    height: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  suggestionScroll: {
    paddingTop: 10,
    gap: 8,
  },
  suggestionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    gap: 5,
  },
  suggestionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginBottom: 10,
    gap: 8,
  },
  filterTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  filterTabText: {
    fontSize: 13,
    fontWeight: '600',
  },
  listContainer: {
    paddingHorizontal: 16,
    paddingBottom: 30,
  },
  itemCard: {
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  orderInput: {
    width: 38,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '800',
    marginRight: 6,
    flexShrink: 0,
    padding: 0,
  },
  checkboxTouch: {
    padding: 3,
    marginTop: 4,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  itemTextContainer: {
    marginLeft: 8,
    marginRight: 8,
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  itemName: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
    flexShrink: 1,
  },
  itemNote: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
    flexShrink: 1,
  },
  topActionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 4,
  },
  itemControlsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 8,
    paddingLeft: 44,
    borderTopWidth: 1,
  },
  controlsLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  qtyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 4,
    height: 32,
  },
  qtyBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  qtyTextTouch: {
    paddingHorizontal: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  qtyText: {
    fontSize: 14,
    fontWeight: '700',
    minWidth: 18,
    textAlign: 'center',
  },
  editBtn: {
    padding: 5,
  },
  deleteBtn: {
    padding: 5,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 30,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginTop: 14,
  },
  emptySubtitle: {
    fontSize: 14,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 20,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  qtyModalContainer: {
    marginHorizontal: 24,
    padding: 20,
    borderRadius: 20,
    borderWidth: 1,
  },
  qtyModalButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  qtyModalBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullModalContainer: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? 16 : 0,
  },
  modernModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  modernModalTitle: {
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  modernModalSubtitle: {
    fontSize: 13,
    marginTop: 2,
    fontWeight: '500',
  },
  closeCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pillWrapper: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  pillTrack: {
    flexDirection: 'row',
    height: 50,
    borderRadius: 999,
    borderWidth: 1,
    padding: 4,
    position: 'relative',
    alignItems: 'center',
  },
  animatedPillIndicator: {
    position: 'absolute',
    top: 4,
    left: 4,
    bottom: 4,
    borderRadius: 999,
    elevation: 3,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
  },
  pillTabButton: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    zIndex: 1,
  },
  pillTabText: {
    fontSize: 14,
    letterSpacing: 0.2,
  },
  fullModalContent: {
    padding: 16,
    paddingBottom: 60,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 18,
    marginBottom: 8,
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  settingLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  settingTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  settingDesc: {
    fontSize: 12,
    marginTop: 2,
  },
  dangerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
  },
  dangerButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
  infoBox: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  guideCard: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  guideHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  guideBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  guideTitle: {
    fontSize: 15,
    fontWeight: '700',
    flex: 1,
  },
  guideText: {
    fontSize: 14,
    lineHeight: 21,
  },
  devRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 5,
  },
  devText: {
    fontSize: 14,
    fontWeight: '500',
  },
});
