import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Send, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';
import SectionHeading from '../common/SectionHeading';
import FormInput from './FormInput';
import NatureSelect, { OptionType } from '../common/NatureSelect';
import { feedbackSchema, FeedbackFormData } from '../../schemas/feedbackSchema';
import { useSubmitFeedbackMutation } from '../../store/api/generatedApi';

export const FeedbackSection: React.FC = () => {
  const { t } = useTranslation();
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitFeedback, { isLoading }] = useSubmitFeedbackMutation();

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FeedbackFormData>({
    resolver: zodResolver(feedbackSchema),
    mode: 'onBlur',
    defaultValues: {
      category: 'general',
    },
  });

  const onSubmit = async (data: FeedbackFormData) => {
    setSubmitError(null);
    try {
      await submitFeedback({ feedbackRequest: data }).unwrap();
      setSubmitted(true);
      reset();
    } catch {
      setSubmitError(
        'Could not reach the feedback endpoint right now. Please try again or open an issue on GitHub.'
      );
    }
  };

  return (
    <section id="feedback" className="py-20 px-4 sm:px-6 lg:px-8 max-w-3xl mx-auto relative z-10">
      <SectionHeading
        tag={t('feedback.tag', 'Get Involved')}
        heading={t('feedback.heading', 'Share Feedback or Join the Waitlist')}
        subheading={t(
          'feedback.subheading',
          'Have a feature suggestion or want to contribute? Send us a message.'
        )}
      />

      <div className="bg-[#111114] p-6 sm:p-10 rounded-2xl border border-white/[0.08] shadow-dark-md">
        {submitted ? (
          <div role="status" className="py-10 flex flex-col items-center justify-center text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-accent/10 border border-accent/20 text-accent flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" strokeWidth={1.75} />
            </div>
            <h3 className="text-lg font-semibold text-dark-50">
              {t('feedback.successMessage', 'Feedback received. Thank you for helping improve the project.')}
            </h3>
            <p className="text-sm text-dark-200 max-w-sm">
              Your note has been logged for review by the maintainers.
            </p>
            <button
              type="button"
              onClick={() => setSubmitted(false)}
              className="ui-btn mt-2 px-4 py-2 min-h-[40px] rounded-lg bg-dark-800 hover:bg-dark-700 border border-white/[0.08] text-xs font-medium text-dark-100 cursor-pointer"
            >
              Send another message
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <FormInput
                id="name"
                autoComplete="name"
                label={t('feedback.nameLabel', 'Your Name')}
                placeholder={t('feedback.namePlaceholder', 'Jane Doe')}
                error={errors.name}
                {...register('name')}
              />

              <FormInput
                id="email"
                type="email"
                autoComplete="email"
                label={t('feedback.emailLabel', 'Email Address')}
                placeholder={t('feedback.emailPlaceholder', 'jane@example.com')}
                error={errors.email}
                {...register('email')}
              />
            </div>

            <Controller
              name="category"
              control={control}
              render={({ field }) => {
                const categoryOptions: OptionType[] = [
                  { value: 'general', label: t('feedback.categoryGeneral', 'General Feedback') },
                  { value: 'feature_request', label: t('feedback.categoryFeature', 'Feature Request') },
                  { value: 'contributor_inquiry', label: t('feedback.categoryContributor', 'Contributor Inquiry') },
                  { value: 'bug_report', label: t('feedback.categoryBug', 'Bug Report') },
                ];
                return (
                  <NatureSelect
                    id="category"
                    label={t('feedback.categoryLabel', 'Topic')}
                    options={categoryOptions}
                    value={categoryOptions.find((opt) => opt.value === field.value)}
                    onChange={(selected) => field.onChange((selected as OptionType)?.value)}
                    error={errors.category}
                  />
                );
              }}
            />

            <div className="space-y-1.5 text-left">
              <label htmlFor="message" className="block text-xs font-mono font-medium text-dark-200">
                {t('feedback.messageLabel', 'Message')}
              </label>
              <textarea
                id="message"
                rows={4}
                aria-invalid={Boolean(errors.message)}
                aria-describedby={errors.message ? 'message-error' : undefined}
                placeholder={t('feedback.messagePlaceholder', "Tell us what you think or how you'd like to collaborate...")}
                {...register('message')}
                className={`w-full px-3.5 py-2.5 rounded-lg bg-dark-900 border text-base sm:text-sm text-dark-50 placeholder:text-dark-300 transition-colors duration-150 ${
                  errors.message
                    ? 'border-red-500 focus:border-red-500'
                    : 'border-white/[0.08] focus:border-accent'
                }`}
              />
              {errors.message && (
                <p id="message-error" role="alert" className="text-xs text-red-400 font-mono">
                  {errors.message.message}
                </p>
              )}
            </div>

            {submitError && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" strokeWidth={1.75} />
                <div className="space-y-1">
                  <p>{submitError}</p>
                  <a
                    href="https://github.com/Akash-ku-Mallick/AI-Job-Hunt/issues"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block underline text-red-100 hover:text-white"
                  >
                    Open an issue on GitHub
                  </a>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="ui-btn ui-btn-lift w-full inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-lg bg-accent hover:bg-accent-hover text-white font-semibold text-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 motion-safe:animate-spin" strokeWidth={1.75} />
                  <span>{t('feedback.submitting', 'Submitting...')}</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" strokeWidth={1.75} />
                  <span>{t('feedback.submit', 'Send Message')}</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </section>
  );
};

export default FeedbackSection;
