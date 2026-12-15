import { DOCUMENT } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Language, translations } from './translations';
import { RESORT_CONFIG, RESORT_PHOTOS } from './resort.config';

type RoomType = 'double' | 'superior' | 'family';
type MealPlan = 'none' | 'breakfast' | 'half-board' | 'full-board' | 'all-inclusive';

function toDateInputValue(date: Date): string {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 10);
}

function addDays(value: string, count: number): string {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + count);
  return toDateInputValue(date);
}

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements AfterViewInit, OnDestroy {
  @ViewChild('bookingDialog') private bookingDialog!: ElementRef<HTMLDialogElement>;
  @ViewChild('roomDialog') private roomDialog!: ElementRef<HTMLDialogElement>;
  private readonly document = inject(DOCUMENT);
  private readonly sanitizer = inject(DomSanitizer);
  private revealObserver?: IntersectionObserver;
  private readonly mealPlanTranslationKeys: Record<MealPlan, keyof typeof translations.fr> = {
    none: 'mealPlanNone',
    breakfast: 'mealPlanBreakfast',
    'half-board': 'mealPlanHalfBoard',
    'full-board': 'mealPlanFullBoard',
    'all-inclusive': 'mealPlanAllInclusive',
  };

  readonly photos = RESORT_PHOTOS;
  readonly config = RESORT_CONFIG;
  readonly mapEmbedUrl: SafeResourceUrl = this.sanitizer.bypassSecurityTrustResourceUrl(
    RESORT_CONFIG.mapEmbedUrl,
  );
  readonly today = toDateInputValue(new Date());
  readonly currentYear = new Date().getFullYear();
  private readonly localeMap: Record<Language, string> = {
    fr: 'fr-FR',
    en: 'en-GB',
    ar: 'ar-TN',
  };
  private readonly roomTranslationKeys: Record<RoomType, keyof typeof translations.fr> = {
    double: 'roomOneTitle',
    superior: 'roomTwoTitle',
    family: 'roomThreeTitle',
  };
  private readonly roomDescriptionKeys: Record<RoomType, keyof typeof translations.fr> = {
    double: 'roomOneText',
    superior: 'roomTwoText',
    family: 'roomThreeText',
  };

  readonly language = signal<Language>('fr');
  readonly menuOpen = signal(false);
  readonly headerScrolled = signal(false);
  readonly checkIn = signal(this.today);
  readonly checkOut = signal(addDays(this.today, 1));
  readonly checkoutMin = computed(() => addDays(this.checkIn(), 1));
  readonly adults = signal(2);
  readonly children = signal(0);
  readonly selectedRoom = signal<RoomType>('double');
  readonly roomDialogCategory = signal<RoomType>('double');
  readonly formStatus = signal('');
  readonly newsletterStatus = signal('');
  readonly bookingWhatsAppUrl = signal('');
  readonly conciergeWhatsAppUrl = signal('');

  get t(): typeof translations.fr {
    return translations[this.language()];
  }

  get direction(): 'ltr' | 'rtl' {
    return this.language() === 'ar' ? 'rtl' : 'ltr';
  }

  get formattedDates(): string {
    if (!this.checkIn() || !this.checkOut()) return this.t.selectDates;
    const locale = this.localeMap[this.language()];
    const formatter = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const start = new Date(`${this.checkIn()}T12:00:00`);
    const end = new Date(`${this.checkOut()}T12:00:00`);
    return `${formatter.format(start)} – ${formatter.format(end)}`;
  }

  get guestSummary(): string {
    const adultKeys: (keyof typeof translations.fr)[] = [
      'adultsOne',
      'adultsOne',
      'adultsTwo',
      'adultsThree',
      'adultsFour',
    ];
    const childKeys: (keyof typeof translations.fr)[] = [
      'childrenZero',
      'childrenOne',
      'childrenTwo',
      'childrenThree',
    ];
    const values = [this.t[adultKeys[this.adults()]]];
    if (this.children() > 0) values.push(this.t[childKeys[this.children()]]);
    return values.join(this.language() === 'ar' ? '، ' : ', ');
  }

  get selectedRoomName(): string {
    return this.t[this.roomTranslationKeys[this.selectedRoom()]];
  }

  get roomDialogTitle(): string {
    return this.t[this.roomTranslationKeys[this.roomDialogCategory()]];
  }

  get roomDialogDescription(): string {
    return this.t[this.roomDescriptionKeys[this.roomDialogCategory()]];
  }

  ngAfterViewInit(): void {
    if (
      typeof window === 'undefined' ||
      !('IntersectionObserver' in window) ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    this.document.body.classList.add('has-motion');
    this.revealObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 },
    );
    this.document.querySelectorAll('.reveal').forEach((element) => this.revealObserver?.observe(element));
  }

  ngOnDestroy(): void {
    this.revealObserver?.disconnect();
    this.document.body.classList.remove('has-motion');
  }

  @HostListener('window:scroll')
  onWindowScroll(): void {
    this.headerScrolled.set(window.scrollY > 24);
  }

  onLanguageChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (!Object.hasOwn(translations, value)) return;

    this.language.set(value as Language);
    this.document.documentElement.lang = value;
    this.document.documentElement.dir = value === 'ar' ? 'rtl' : 'ltr';
    this.updateDocumentMetadata();

    try {
      localStorage.setItem('medina-language', value);
    } catch {
      // Language switching remains available when browser storage is disabled.
    }
  }

  restoreLanguage(): void {
    try {
      const savedLanguage = localStorage.getItem('medina-language');
      if (savedLanguage && Object.hasOwn(translations, savedLanguage)) {
        this.language.set(savedLanguage as Language);
        this.document.documentElement.lang = savedLanguage;
        this.document.documentElement.dir = savedLanguage === 'ar' ? 'rtl' : 'ltr';
      }
    } catch {
      // The default French language remains available without browser storage.
    }
  }

  closeDialog(dialog: HTMLDialogElement): void {
    dialog.close();
  }

  closeOnBackdrop(event: MouseEvent, dialog: HTMLDialogElement): void {
    if (event.target === event.currentTarget) dialog.close();
  }

  constructor() {
    this.restoreLanguage();
    this.document.documentElement.lang = this.language();
    this.document.documentElement.dir = this.direction;
    this.updateDocumentMetadata();
  }

  private updateDocumentMetadata(): void {
    const language = this.language();
    this.document.title =
      language === 'en'
        ? 'Medina Belisaire & Thalasso — Yasmine Hammamet, Tunisia'
        : language === 'ar'
          ? 'مدينة بلزاير و تالاسو — ياسمين الحمامات، تونس'
          : 'Medina Belisaire & Thalasso — Yasmine Hammamet, Tunisie';
    this.document
      .querySelector('meta[name="description"]')
      ?.setAttribute('content', this.t.metaDescription);
  }

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  onCheckInChange(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.checkIn.set(value);
    if (this.checkOut() <= value) this.checkOut.set(addDays(value, 1));
  }

  onCheckOutChange(event: Event): void {
    this.checkOut.set((event.target as HTMLInputElement).value);
  }

  onAdultsChange(event: Event): void {
    this.adults.set(Number((event.target as HTMLSelectElement).value));
  }

  onChildrenChange(event: Event): void {
    this.children.set(Number((event.target as HTMLSelectElement).value));
  }

  onRoomChange(event: Event): void {
    this.selectedRoom.set((event.target as HTMLSelectElement).value as RoomType);
  }

  submitBooking(event: SubmitEvent): void {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    if (!form.reportValidity()) return;

    if (this.checkOut() <= this.checkIn()) {
      const checkoutInput = form.elements.namedItem('checkout') as HTMLInputElement;
      checkoutInput.setCustomValidity(this.t.dateInvalid);
      checkoutInput.reportValidity();
      return;
    }

    this.bookingDialog.nativeElement.showModal();
  }

  sendBookingToWhatsApp(event: SubmitEvent): void {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    if (!form.reportValidity()) return;

    const values = new FormData(form);
    const mealPlan = values.get('mealPlan') as MealPlan;
    const currency = values.get('currency') as string;
    const email = String(values.get('email') ?? '').trim();
    const notes = String(values.get('notes') ?? '').trim();
    const lines = [
      this.t.whatsappTitle,
      '',
      this.t.whatsappDisclaimer,
      '',
      `${this.t.whatsappName}: ${String(values.get('name') ?? '').trim()}`,
      ...(email ? [`${this.t.whatsappEmail}: ${email}`] : []),
      `${this.t.whatsappCheckin}: ${this.formatDate(this.checkIn())}`,
      `${this.t.whatsappCheckout}: ${this.formatDate(this.checkOut())}`,
      `${this.t.whatsappAdults}: ${this.adults()}`,
      `${this.t.whatsappChildren}: ${this.children()}`,
      `${this.t.whatsappRoom}: ${this.selectedRoomName}`,
      `${this.t.whatsappMealPlan}: ${this.t[this.mealPlanTranslationKeys[mealPlan]]}`,
      `${this.t.whatsappCurrency}: ${currency}`,
      this.t.whatsappSettlement,
      `${this.t.whatsappNotes}: ${notes || this.t.whatsappNone}`,
    ];
    const url = this.makeWhatsAppUrl(lines.join('\n'));
    this.bookingWhatsAppUrl.set(url);
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  clearDateError(event: Event): void {
    (event.target as HTMLInputElement).setCustomValidity('');
  }

  openRoomDetails(room: RoomType): void {
    this.roomDialogCategory.set(room);
    this.roomDialog.nativeElement.showModal();
  }

  chooseRoomFromDialog(): void {
    this.selectedRoom.set(this.roomDialogCategory());
    this.roomDialog.nativeElement.close();
    this.document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth' });
  }

  sendContactInquiry(event: SubmitEvent): void {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    if (!form.reportValidity()) return;
    const values = new FormData(form);
    const email = String(values.get('email') ?? '').trim();
    const message = [
      this.t.whatsappContactTitle,
      '',
      `${this.t.whatsappName}: ${String(values.get('name') ?? '').trim()}`,
      `${this.t.whatsappEmail}: ${email}`,
      `${this.t.messageLabel}: ${String(values.get('message') ?? '').trim()}`,
    ].join('\n');
    const url = this.makeWhatsAppUrl(message);
    this.conciergeWhatsAppUrl.set(url);
    this.formStatus.set(this.t.formPrepared);
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  submitNewsletter(event: SubmitEvent): void {
    event.preventDefault();
    this.newsletterStatus.set(this.t.newsletterUnavailable);
  }

  private makeWhatsAppUrl(message: string): string {
    return `${RESORT_CONFIG.whatsappBaseUrl}/${RESORT_CONFIG.whatsappPhone}?text=${encodeURIComponent(message)}`;
  }

  private formatDate(value: string): string {
    const date = new Date(`${value}T12:00:00`);
    return new Intl.DateTimeFormat(this.localeMap[this.language()], {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  }
}
