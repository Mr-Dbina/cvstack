import { emptyCv, type Cv, type TemplateId } from './schema';

/** Fictional CV for the template thumbnails and the tests. */
export function sampleCv(templateId: TemplateId): Cv {
  const cv = emptyCv(templateId);
  return {
    ...cv,
    data: {
      fullName: 'Mariel Santos',
      headline: 'Junior Web Developer',
      email: 'mariel.santos@example.com',
      phone: '+63 900 000 0000',
      address: 'Legazpi City, Albay',
      links: [{ id: 'l1', label: 'Portfolio', url: 'mariel.example.com' }],
      summary:
        'Information technology graduate who builds accessible web apps. Led a four-person capstone team and enjoys turning paper processes into simple tools.',
      experience: [
        {
          id: 'x1',
          role: 'Web Development Intern',
          company: 'Bayview Print Shop',
          location: 'Legazpi City',
          start: 'January 2026',
          end: 'April 2026',
          description:
            'Built an order form that replaced a paper logbook\nFixed layout problems on the shop website for small phones\nWrote a two-page guide so staff could update prices themselves',
        },
      ],
      education: [
        {
          id: 'e1',
          degree: 'BS Information Technology',
          school: 'Bicol Example College',
          location: 'Albay',
          start: '2022',
          end: '2026',
          description: 'Capstone: clinic queue system used by two campus offices',
        },
      ],
      projects: [
        {
          id: 'p1',
          name: 'Clinic Queue',
          url: 'github.com/example/clinic-queue',
          description: 'Students reserve a slot by phone and see the current number live',
        },
      ],
      skills: ['HTML and CSS', 'JavaScript', 'React', 'PHP', 'MySQL', 'Figma'].map((name, i) => ({ id: `s${i}`, name })),
      certifications: [{ id: 'c1', name: 'Responsive Web Design', issuer: 'Example Academy', date: '2025' }],
    },
  };
}
