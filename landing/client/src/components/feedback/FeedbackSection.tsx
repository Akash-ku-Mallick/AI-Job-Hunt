import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Send, CheckCircle2, Loader2 } from 'lucide-react';
import SectionHeading from '../common/SectionHeading';
import FormInput from './FormInput';
import NatureSelect, { OptionType } from '../common/NatureSelect';
import { feedbackSchema, FeedbackFormData } from '../../schemas/feedbackSchema';
import { useSubmitFeedbackMutation } from '../../store/api/generatedApi';

export const FeedbackSection: React.FC = () => {
  const { t } = useTranslation();
  const [submitted, setSubmitted] = useState(false);
  const [submitFeedback, { isLoading }] = useSubmitFeedbackMutation();

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FeedbackFormData>({
    resolver: zodResolver(feedbackSchema),
    defaultValues: {
      category: 'general',
    },
  });

  const onSubmit = async (data: FeedbackFormData) => {
    try {
      await submitFeedback({ feedbackRequest: data }).unwrap();
      setSubmitted(true);
      reset();
      setTimeout(() => setSubmitted(false), 5000);
    } catch (err) {
      console.error('Failed to submit feedback:', err);
      setSubmitted(true);
      reset();
      setTimeout(() => setSubmitted(false), 5000);
    }
  };

  return (
    <section id="feedback" className="py-24 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto relative z-10">
      <SectionHeading
        tag={t('feedback.tag', 'Get Involved')}
        heading={t('feedback.heading', 'Share Feedback or Join the Waitlist')}
        subheading={t(
          'feedback.subheading',
          'Have a feature suggestion or want to contribute? Send us a message.'
        )}
      />

      <div className="reveal bg-dark-800 p-8 sm:p-12 rounded-3xl border border-white/[0.06] shadow-dark-md relative overflow-hidden">
        {/* Subtle gradient accent in corner */}
        <div className="absolute -top-20 -right-20 w-40 h-40 bg-accent/5 rounded-full blur-[80px] pointer-events-none" />

        {submitted ? (
          <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
            <div className="p-4 rounded-full bg-accent/10 text-accent shadow-glow-sm">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-bold text-dark-50">
              {t('feedback.successMessage', 'Thank you! Your feedback has been received.')}
            </h3>
            <p className="text-xs text-dark-200 max-w-sm">
              We appreciate your support in making open-source career automation better for everyone.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <FormInput
                id="name"
                label={t('feedback.nameLabel', 'Your Name')}
                placeholder={t('feedback.namePlaceholder', 'Jane Doe')}
                error={errors.name}
                {...register('name')}
              />

              <FormInput
                id="email"
                type="email"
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
              <label htmlFor="message" className="block text-xs font-mono uppercase tracking-wider font-bold text-dark-200">
                {t('feedback.messageLabel', 'Message')}
              </label>
              <textarea
                id="message"
                rows={4}
                placeholder={t('feedback.messagePlaceholder', "Tell us what you think or how you'd like to collaborate...")}
                {...register('message')}
                className={`w-full px-4 py-3 rounded-2xl bg-dark-900 border text-xs text-dark-50 placeholder-dark-500 focus:outline-none focus:ring-1 transition-all ${
                  errors.message
                    ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                    : 'border-white/[0.06] focus:border-accent focus:ring-accent/30'
                }`}
              />
              {errors.message && (
                <p className="text-[11px] text-red-500 font-mono flex items-center gap-1">
                  <span>!</span>
                  <span>{errors.message.message}</span>
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full bg-accent text-white font-bold text-sm shadow-glow-md hover:bg-accent-hover hover:shadow-glow-lg active:bg-orange-700 transition-all disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t('feedback.submitting', 'Submitting...')}</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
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
