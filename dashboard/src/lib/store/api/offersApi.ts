import { baseApi } from './baseApi';

export interface OfferItem {
  _id?: string;
  company: string;
  role: string;
  salary?: string;
  location?: string;
  status: string;
  dateAdded?: string;
  dateReceived?: string;
  senderEmail?: string;
  subject?: string;
  emailBody?: string;
  deadline?: string;
  classification?: {
    intent?: string;
    confidence?: number;
    reasoning?: string;
    company_name?: string;
    role_title?: string;
    [key: string]: any;
  };
  notes?: string;
  [key: string]: any;
}

export interface OffersResponse {
  offers: OfferItem[];
}

export const offersApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getOffers: builder.query<OffersResponse, void>({
      query: () => '/offers',
      providesTags: ['Offers'],
    }),

    addOffer: builder.mutation<{ success: boolean; offer: OfferItem }, OfferItem>({
      query: (body) => ({
        url: '/offers',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Offers', 'Activities'],
    }),
  }),
});

export const {
  useGetOffersQuery,
  useAddOfferMutation,
} = offersApi;
